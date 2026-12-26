"""OBSYRA Core Agent Runner.

Coordinates multi-turn Gemini conversations, tool calling loops, graceful tool
error recovery, Sentry Agent Tracing spans, and honest token measurement.
"""

from __future__ import annotations

import time
import uuid
from datetime import datetime, timezone
from typing import Any, Callable

from google import genai
from google.genai import types

from analytics.metrics_store import MetricsStore
from config.settings import ObsyraSettings
from observability.sentry_setup import ExecutionTracer
from tools.registry import build_tool_declarations, dispatch_tool

SYSTEM_INSTRUCTION = (
    "You are OBSYRA ('See Beyond Execution'), a transparent, precision AI Agent. "
    "Invoke your registered tools for calculations, timezone/date lookups, text "
    "summarization, and web-grounded research. If a tool returns an error, report "
    "the exact failure transparently and guide the user toward a valid input."
)


class ObsyraAgent:
    def __init__(self, settings: ObsyraSettings, store: MetricsStore) -> None:
        if not settings.gemini_configured:
            raise RuntimeError(
                "GEMINI_API_KEY is missing. Copy .env.example to .env and set your key."
            )
        self.settings = settings
        self.store = store
        self.client = genai.Client(api_key=settings.gemini_api_key)
        self.tools = build_tool_declarations()
        self.history: list[types.Content] = []

    def reset_conversation(self) -> None:
        self.history.clear()

    def run(
        self,
        prompt: str,
        on_status: Callable[[str], None] | None = None,
    ) -> dict[str, Any]:
        """Execute a user prompt with full tool calling and Sentry span tracing."""
        execution_id = f"exec_{uuid.uuid4().hex[:12]}"
        started_at = datetime.now(timezone.utc).isoformat()
        start_perf = time.perf_counter()
        tracer = ExecutionTracer()

        tool_calls_log: list[dict[str, Any]] = []
        citations: list[dict[str, str]] = []
        seen_urls: set[str] = set()

        input_tokens = 0
        output_tokens = 0
        total_tokens = 0
        api_reported_hops = 0
        estimated_hops = 0
        model_calls = 0

        working_contents: list[types.Content] = list(self.history)
        working_contents.append(
            types.Content(role="user", parts=[types.Part.from_text(text=prompt)])
        )

        final_text = ""
        error_info: dict[str, str] | None = None

        try:
            with tracer.span(
                op="gen_ai.invoke_agent",
                name="obsyra.agent.run",
                attributes={
                    "gen_ai.agent.name": "OBSYRA",
                    "gen_ai.request.model": self.settings.gemini_model,
                    "obsyra.execution_id": execution_id,
                },
            ) as root_span:
                for hop in range(1, 6):
                    model_calls += 1
                    if on_status:
                        on_status(
                            "Reasoning with Gemini..."
                            if hop == 1
                            else f"Synthesizing tool outputs (pass {hop})..."
                        )

                    with tracer.span(
                        op="gen_ai.chat",
                        name=f"gemini.generate_content #{hop}",
                        parent_span_id=root_span.span_id,
                        attributes={"gen_ai.request.model": self.settings.gemini_model, "obsyra.hop": hop},
                    ) as chat_span:
                        response = self.client.models.generate_content(
                            model=self.settings.gemini_model,
                            contents=working_contents,
                            config=types.GenerateContentConfig(
                                system_instruction=SYSTEM_INSTRUCTION,
                                tools=self.tools,
                            ),
                        )

                        usage = getattr(response, "usage_metadata", None)
                        if usage is not None and getattr(usage, "total_token_count", None) is not None:
                            api_reported_hops += 1
                            in_tok = int(getattr(usage, "prompt_token_count", 0) or 0)
                            out_tok = int(getattr(usage, "candidates_token_count", 0) or 0)
                            tot_tok = int(getattr(usage, "total_token_count", 0) or (in_tok + out_tok))
                            input_tokens += in_tok
                            output_tokens += out_tok
                            total_tokens += tot_tok
                            chat_span.attributes["gen_ai.usage.input_tokens"] = in_tok
                            chat_span.attributes["gen_ai.usage.output_tokens"] = out_tok
                            chat_span.attributes["gen_ai.usage.total_tokens"] = tot_tok
                            chat_span.attributes["obsyra.usage_source"] = "api_reported"
                        else:
                            estimated_hops += 1
                            est_in = max(1, len(prompt) // 4)
                            est_out = max(1, len(response.text or "") // 4)
                            input_tokens += est_in
                            output_tokens += est_out
                            total_tokens += est_in + est_out
                            chat_span.attributes["obsyra.usage_source"] = "estimated"

                    candidates = getattr(response, "candidates", None) or []
                    if candidates and candidates[0].content:
                        working_contents.append(candidates[0].content)

                    fn_calls = getattr(response, "function_calls", None) or []
                    if not fn_calls:
                        final_text = (response.text or "").strip()
                        break

                    response_parts: list[types.Part] = []
                    for fc in fn_calls:
                        tool_name = fc.name or "unknown"
                        tool_args = dict(fc.args or {})
                        if on_status:
                            on_status(f"Executing tool: {tool_name}...")

                        tool_start = time.perf_counter()
                        try:
                            with tracer.span(
                                op="gen_ai.execute_tool",
                                name=f"tool.{tool_name}",
                                parent_span_id=root_span.span_id,
                                attributes={"gen_ai.tool.name": tool_name},
                            ):
                                raw_result = dispatch_tool(
                                    name=tool_name,
                                    arguments=tool_args,
                                    client=self.client,
                                    model=self.settings.gemini_model,
                                )

                            sub_usage = raw_result.pop("_usage", None)
                            if isinstance(sub_usage, dict):
                                input_tokens += int(sub_usage.get("input_tokens", 0))
                                output_tokens += int(sub_usage.get("output_tokens", 0))
                                total_tokens += int(sub_usage.get("total_tokens", 0))
                                if sub_usage.get("api_reported"):
                                    api_reported_hops += 1
                                else:
                                    estimated_hops += 1

                            for src in raw_result.get("sources", []) or []:
                                url = src.get("url", "")
                                if url and url not in seen_urls:
                                    seen_urls.add(url)
                                    citations.append(src)

                            tool_calls_log.append(
                                {
                                    "name": tool_name,
                                    "arguments": tool_args,
                                    "status": "ok",
                                    "duration_ms": max(1, int((time.perf_counter() - tool_start) * 1000)),
                                    "result": raw_result,
                                }
                            )
                            response_parts.append(
                                types.Part.from_function_response(
                                    name=tool_name,
                                    response={"status": "ok", "data": raw_result},
                                )
                            )
                        except Exception as tool_exc:
                            tool_calls_log.append(
                                {
                                    "name": tool_name,
                                    "arguments": tool_args,
                                    "status": "error",
                                    "duration_ms": max(1, int((time.perf_counter() - tool_start) * 1000)),
                                    "error": str(tool_exc),
                                }
                            )
                            response_parts.append(
                                types.Part.from_function_response(
                                    name=tool_name,
                                    response={"status": "error", "error": str(tool_exc)},
                                )
                            )

                    working_contents.append(types.Content(role="user", parts=response_parts))

                root_span.attributes["obsyra.model_calls"] = model_calls
                root_span.attributes["obsyra.tool_calls"] = len(tool_calls_log)
                root_span.attributes["gen_ai.usage.total_tokens"] = total_tokens

            self.history = working_contents[-24:]
        except Exception as exc:
            error_info = {"type": type(exc).__name__, "message": str(exc)}

        tracer.flush()
        duration_ms = max(1, int((time.perf_counter() - start_perf) * 1000))
        token_source = (
            "mixed"
            if api_reported_hops > 0 and estimated_hops > 0
            else ("api_reported" if api_reported_hops > 0 else "estimated")
        )

        record = {
            "id": execution_id,
            "trace_id": tracer.trace_id,
            "prompt": prompt,
            "response": final_text,
            "model": self.settings.gemini_model,
            "status": "error" if error_info else "success",
            "started_at": started_at,
            "ended_at": datetime.now(timezone.utc).isoformat(),
            "duration_ms": duration_ms,
            "model_calls": model_calls,
            "tool_calls": tool_calls_log,
            "citations": citations,
            "tokens": {
                "input_tokens": input_tokens,
                "output_tokens": output_tokens,
                "total_tokens": total_tokens,
                "source": token_source,
            },
            "spans": [s.to_dict() for s in tracer.spans],
            "sentry_forwarded": tracer.sentry_forwarded,
            "error": error_info,
        }
        self.store.append(record)
        return record

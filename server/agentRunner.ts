import crypto from "crypto";
import type {
  AgentStreamEvent,
  ExecutionRecord,
  MeasurementSource,
  ResearchCitation,
  TokenUsageMetrics,
  ToolCallRecord,
} from "../src/types/obsyra.js";
import { getGeminiClient, OBSYRA_MODEL } from "./geminiClient.js";
import {
  createTraceCollector,
  flushSentryIfEnabled,
  runTracedSpan,
} from "./sentryTracing.js";
import { executeObsyraTool, OBSYRA_TOOL_DECLARATIONS } from "./tools.js";
import { recordExecution } from "./executionStore.js";

const SYSTEM_INSTRUCTION = `You are OBSYRA ("See Beyond Execution"), an intelligent, transparent AI Agent built for precision task execution.

Guidelines:
- Use your registered tools whenever a request involves math calculations (calculator), current date/time or timezone conversions (get_current_datetime), summarizing user-supplied text (summarize_text), or looking up factual/recent web information (basic_research).
- You may invoke multiple tools in sequence or in parallel when a task requires combining capabilities.
- If a tool returns an error (such as division by zero or an invalid timezone), explain the exact error clearly to the user and suggest a valid correction rather than hiding or guessing past the error.
- Keep responses concise, structured, accurate, and grounded strictly in tool outputs and conversation context. Never invent measurements, citations, or tool results.`;

// Server-side conversation step history keyed by sessionId (max 24 steps per session)
type StoredInteractionStep = Record<string, unknown>;
const sessionHistory = new Map<string, StoredInteractionStep[]>();
const MAX_SESSIONS = 100;
const MAX_STORED_STEPS = 40;

export function clearSessionHistory(sessionId: string): void {
  sessionHistory.delete(sessionId);
}

function estimateTokensFromText(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return Math.max(1, Math.ceil(cleaned.length / 4));
}

function formatGeminiError(err: unknown): { type: string; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes("API_KEY_INVALID") || raw.includes("PERMISSION_DENIED") || raw.includes("403")) {
    return {
      type: "AuthenticationError",
      message:
        "Gemini API key was rejected (403/400). Verify GEMINI_API_KEY in Settings > Secrets.",
    };
  }
  if (
    raw.includes("RESOURCE_EXHAUSTED") ||
    raw.includes("429") ||
    raw.toLowerCase().includes("too_many_requests") ||
    raw.toLowerCase().includes("exceeded your current quota")
  ) {
    return {
      type: "RateLimitError",
      message:
        "Gemini API quota or rate limit exceeded (429). Wait briefly or configure a billing-enabled key in Settings > Secrets.",
    };
  }
  return {
    type: err instanceof Error ? err.name || "AgentExecutionError" : "AgentExecutionError",
    message: raw,
  };
}

export async function runObsyraAgent(params: {
  prompt: string;
  sessionId: string;
  onEvent?: (event: AgentStreamEvent) => void;
}): Promise<ExecutionRecord> {
  const { prompt, sessionId, onEvent } = params;
  const executionId = `exec_${crypto.randomBytes(6).toString("hex")}`;
  const startedAtIso = new Date().toISOString();
  const rootStartPerf = performance.now();

  const collector = createTraceCollector((phase, span) => {
    onEvent?.({
      type: phase === "started" ? "span.started" : "span.completed",
      timestamp: new Date().toISOString(),
      executionId,
      traceId: collector.traceId,
      span,
    });
  });

  onEvent?.({
    type: "execution.started",
    timestamp: startedAtIso,
    executionId,
    traceId: collector.traceId,
    stage: "Initializing agent trace",
    detail: `Model ${OBSYRA_MODEL} · Session ${sessionId.slice(0, 8)}`,
  });

  const toolCalls: ToolCallRecord[] = [];
  const allCitations: ResearchCitation[] = [];
  const seenCitationUrls = new Set<string>();

  let modelCalls = 0;
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalThoughtTokens = 0;
  let totalToolUseTokens = 0;
  let totalTokens = 0;
  let apiReportedCount = 0;
  let estimatedCount = 0;

  const priorSteps = sessionHistory.get(sessionId) ?? [];
  const workingSteps: StoredInteractionStep[] = [
    ...priorSteps,
    {
      type: "user_input",
      content: [{ type: "text", text: prompt }],
    },
  ];

  let finalResponseText = "";
  let executionError: ExecutionRecord["error"] | undefined;

  try {
    await runTracedSpan(
      collector,
      {
        op: "gen_ai.invoke_agent",
        name: "obsyra.agent.run",
        attributes: {
          "gen_ai.agent.name": "OBSYRA",
          "gen_ai.request.model": OBSYRA_MODEL,
          "obsyra.execution_id": executionId,
          "obsyra.session_id": sessionId,
        },
      },
      async (rootSpan) => {
        const ai = getGeminiClient();
        const MAX_HOPS = 5;

        for (let hop = 1; hop <= MAX_HOPS; hop++) {
          modelCalls += 1;
          onEvent?.({
            type: "status.update",
            timestamp: new Date().toISOString(),
            executionId,
            traceId: collector.traceId,
            stage: hop === 1 ? "Reasoning with Gemini" : `Synthesizing tool results (pass ${hop})`,
            detail: `Calling ${OBSYRA_MODEL} via Interactions API`,
          });

          const interaction = await runTracedSpan(
            collector,
            {
              op: "gen_ai.chat",
              name: `gemini.interactions.create #${hop}`,
              parentSpanId: rootSpan.spanId,
              attributes: {
                "gen_ai.request.model": OBSYRA_MODEL,
                "obsyra.hop": hop,
                "obsyra.tools_declared": OBSYRA_TOOL_DECLARATIONS.length,
              },
            },
            async (chatSpan) => {
              const res = await ai.interactions.create({
                model: OBSYRA_MODEL,
                input: workingSteps as never,
                system_instruction: SYSTEM_INSTRUCTION,
                tools: OBSYRA_TOOL_DECLARATIONS,
                generation_config: {
                  thinking_level: "low",
                },
                store: false,
              });

              const usage = res.usage;
              const hasApiUsage =
                typeof usage?.total_tokens === "number" ||
                typeof usage?.total_input_tokens === "number" ||
                typeof usage?.total_output_tokens === "number";

              if (hasApiUsage) {
                apiReportedCount += 1;
                const inTok = usage?.total_input_tokens ?? 0;
                const outTok = usage?.total_output_tokens ?? 0;
                const thoughtTok = usage?.total_thought_tokens ?? 0;
                const toolTok = usage?.total_tool_use_tokens ?? 0;
                const totTok = usage?.total_tokens ?? inTok + outTok + thoughtTok;

                totalInputTokens += inTok;
                totalOutputTokens += outTok;
                totalThoughtTokens += thoughtTok;
                totalToolUseTokens += toolTok;
                totalTokens += totTok;

                chatSpan.attributes["gen_ai.usage.input_tokens"] = inTok;
                chatSpan.attributes["gen_ai.usage.output_tokens"] = outTok;
                chatSpan.attributes["gen_ai.usage.total_tokens"] = totTok;
                chatSpan.attributes["obsyra.usage_source"] = "api_reported";
              } else {
                estimatedCount += 1;
                const estIn = estimateTokensFromText(prompt);
                const estOut = estimateTokensFromText(res.output_text ?? "");
                totalInputTokens += estIn;
                totalOutputTokens += estOut;
                totalTokens += estIn + estOut;

                chatSpan.attributes["gen_ai.usage.input_tokens"] = estIn;
                chatSpan.attributes["gen_ai.usage.output_tokens"] = estOut;
                chatSpan.attributes["gen_ai.usage.total_tokens"] = estIn + estOut;
                chatSpan.attributes["obsyra.usage_source"] = "estimated";
              }

              return res;
            }
          );

          const returnedSteps = (interaction.steps ?? []) as unknown as StoredInteractionStep[];
          workingSteps.push(...returnedSteps);

          const pendingCalls = (interaction.steps ?? []).filter(
            (step): step is Extract<typeof step, { type: "function_call" }> =>
              step.type === "function_call"
          );

          if (pendingCalls.length === 0) {
            finalResponseText =
              interaction.output_text?.trim() ||
              "Execution completed with no text output returned by the model.";
            break;
          }

          // Execute requested tools sequentially or in parallel, tracing each individually
          const resultSteps: StoredInteractionStep[] = [];

          for (const call of pendingCalls) {
            const callArgs =
              call.arguments && typeof call.arguments === "object"
                ? (call.arguments as Record<string, unknown>)
                : {};

            onEvent?.({
              type: "tool.started",
              timestamp: new Date().toISOString(),
              executionId,
              traceId: collector.traceId,
              stage: `Executing tool: ${call.name}`,
              detail: JSON.stringify(callArgs),
            });

            const toolStartPerf = performance.now();
            let toolRecord: ToolCallRecord;

            try {
              const outcome = await runTracedSpan(
                collector,
                {
                  op: "gen_ai.execute_tool",
                  name: `tool.${call.name}`,
                  parentSpanId: rootSpan.spanId,
                  attributes: {
                    "gen_ai.tool.name": call.name,
                    "gen_ai.tool.call.id": call.id,
                  },
                },
                async (toolSpan) => {
                  const res = await executeObsyraTool(call.name, callArgs);
                  if (res.subUsage) {
                    if (res.subUsage.apiReported) {
                      apiReportedCount += 1;
                    } else {
                      estimatedCount += 1;
                    }
                    totalInputTokens += res.subUsage.inputTokens;
                    totalOutputTokens += res.subUsage.outputTokens;
                    totalThoughtTokens += res.subUsage.thoughtTokens;
                    totalTokens += res.subUsage.totalTokens;
                    toolSpan.attributes["gen_ai.usage.total_tokens"] = res.subUsage.totalTokens;
                  }
                  return res;
                }
              );

              const toolDurationMs = Math.max(1, Math.round(performance.now() - toolStartPerf));

              if (outcome.citations) {
                for (const c of outcome.citations) {
                  if (!seenCitationUrls.has(c.url)) {
                    seenCitationUrls.add(c.url);
                    allCitations.push(c);
                  }
                }
              }

              toolRecord = {
                callId: call.id,
                name: call.name,
                arguments: callArgs,
                status: "ok",
                durationMs: toolDurationMs,
                result: outcome.output,
                citations: outcome.citations,
              };

              resultSteps.push({
                type: "function_result",
                call_id: call.id,
                name: call.name,
                result: JSON.stringify({ status: "ok", data: outcome.output }),
              });
            } catch (toolErr) {
              const toolDurationMs = Math.max(1, Math.round(performance.now() - toolStartPerf));
              const message = toolErr instanceof Error ? toolErr.message : String(toolErr);

              toolRecord = {
                callId: call.id,
                name: call.name,
                arguments: callArgs,
                status: "error",
                durationMs: toolDurationMs,
                error: message,
              };

              // Gracefully hand structured error back to Gemini so the agent recovers transparently
              resultSteps.push({
                type: "function_result",
                call_id: call.id,
                name: call.name,
                result: JSON.stringify({ status: "error", error: message }),
              });
            }

            toolCalls.push(toolRecord);
            onEvent?.({
              type: "tool.completed",
              timestamp: new Date().toISOString(),
              executionId,
              traceId: collector.traceId,
              toolCall: toolRecord,
            });
          }

          workingSteps.push(...resultSteps);

          if (hop === MAX_HOPS) {
            finalResponseText =
              "Reached maximum tool execution depth (5 steps). Review the execution trace for tool outputs.";
          }
        }

        rootSpan.attributes["obsyra.model_calls"] = modelCalls;
        rootSpan.attributes["obsyra.tool_calls"] = toolCalls.length;
        rootSpan.attributes["gen_ai.usage.total_tokens"] = totalTokens;
      }
    );

    // Save clean conversation history for multi-turn context
    if (sessionHistory.size >= MAX_SESSIONS && !sessionHistory.has(sessionId)) {
      const oldestKey = sessionHistory.keys().next().value;
      if (oldestKey) sessionHistory.delete(oldestKey);
    }
    const trimmed =
      workingSteps.length > MAX_STORED_STEPS
        ? workingSteps.slice(workingSteps.length - MAX_STORED_STEPS)
        : workingSteps;
    sessionHistory.set(sessionId, trimmed);
  } catch (err) {
    const formatted = formatGeminiError(err);
    executionError = {
      type: formatted.type,
      message: formatted.message,
      recoverable: true,
    };
  }

  await flushSentryIfEnabled();

  const durationMs = Math.max(1, Math.round(performance.now() - rootStartPerf));
  const endedAtIso = new Date().toISOString();

  let tokenSource: MeasurementSource = "api_reported";
  if (apiReportedCount > 0 && estimatedCount > 0) {
    tokenSource = "mixed";
  } else if (apiReportedCount === 0) {
    tokenSource = "estimated";
  }

  const tokens: TokenUsageMetrics = {
    inputTokens: totalInputTokens,
    outputTokens: totalOutputTokens,
    thoughtTokens: totalThoughtTokens,
    toolUseTokens: totalToolUseTokens,
    totalTokens,
    source: tokenSource,
  };

  const record: ExecutionRecord = {
    id: executionId,
    traceId: collector.traceId,
    sessionId,
    prompt,
    response: finalResponseText,
    model: OBSYRA_MODEL,
    status: executionError ? "error" : "success",
    startedAt: startedAtIso,
    endedAt: endedAtIso,
    durationMs,
    modelCalls,
    toolCalls,
    citations: allCitations,
    tokens,
    spans: collector.spans,
    sentryForwarded: collector.sentryForwarded,
    error: executionError,
  };

  recordExecution(record);

  if (executionError) {
    onEvent?.({
      type: "execution.error",
      timestamp: endedAtIso,
      executionId,
      traceId: collector.traceId,
      execution: record,
      error: executionError.message,
    });
  } else {
    onEvent?.({
      type: "execution.completed",
      timestamp: endedAtIso,
      executionId,
      traceId: collector.traceId,
      execution: record,
    });
  }

  return record;
}

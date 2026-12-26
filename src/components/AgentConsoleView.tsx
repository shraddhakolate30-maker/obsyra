import React, { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  AlertCircle,
  Loader2,
  Wrench,
  Activity,
} from "lucide-react";
import type {
  ChatMessage,
  ExecutionRecord,
  TraceSpan,
} from "../types/obsyra";
import { SpanWaterfall } from "./SpanWaterfall";

interface AgentConsoleViewProps {
  messages: ChatMessage[];
  activeExecution: ExecutionRecord | null;
  liveSpans: TraceSpan[];
  liveStage: string | null;
  liveDetail: string | null;
  isRunning: boolean;
  geminiConfigured: boolean;
  activeModel: string;
  sentryDsnConfigured: boolean;
  onSendPrompt: (prompt: string) => void;
  onSelectExecution: (executionId: string) => void;
  onInspectTrace: (executionId: string) => void;
}

const STARTER_PROMPTS = [
  {
    label: "Calculate & Check Timezone",
    prompt:
      "Calculate (24850 * 0.145) + sqrt(1764) and tell me the current exact time in Asia/Tokyo and America/New_York.",
  },
  {
    label: "Live Grounded Research",
    prompt:
      "Research what OpenTelemetry GenAI semantic conventions are used for AI agent tracing and list key span operations.",
  },
  {
    label: "Summarize Technical Text",
    prompt:
      "Summarize this in 3 executive bullets: Modern AI agents combine large language models with deterministic tool execution loops. Without span-level observability, teams cannot tell whether latency comes from model reasoning, slow external tools, or silent tool exceptions. Instrumenting every invoke_agent, chat, and execute_tool call exposes exact token consumption, failure root causes, and P95 response times.",
  },
  {
    label: "Test Graceful Error Capture",
    prompt:
      "Use the calculator tool to compute (500 / 0) and also check the current time in Mars/Olympus_Mons so I can verify error handling and Sentry span capture.",
  },
];

export const AgentConsoleView: React.FC<AgentConsoleViewProps> = ({
  messages,
  activeExecution,
  liveSpans,
  liveStage,
  liveDetail,
  isRunning,
  geminiConfigured,
  activeModel,
  sentryDsnConfigured,
  onSendPrompt,
  onSelectExecution,
  onInspectTrace,
}) => {
  const [input, setInput] = useState("");
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>({});
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, liveStage, liveSpans.length]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isRunning) return;
    setInput("");
    onSendPrompt(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  const toggleTool = (key: string) => {
    setExpandedTools((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const displayedSpans = isRunning ? liveSpans : activeExecution?.spans ?? [];
  const displayedDuration = isRunning
    ? Math.max(1, ...liveSpans.map((s) => s.offsetMs + s.durationMs))
    : activeExecution?.durationMs ?? 0;

  return (
    <div className="h-full grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_390px] overflow-hidden bg-[#000000]">
      {/* Main Conversational Workspace */}
      <div className="flex flex-col min-h-0 border-r border-[#262626]">
        {!geminiConfigured && (
          <div className="px-6 py-3 bg-[#111111] border-b border-[#333333] text-xs text-[#A0A0A0] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-[#FFFFFF] shrink-0" />
            <span>
              Gemini API key is not detected in server environment. Configure{" "}
              <code className="font-mono text-[#FFFFFF]">GEMINI_API_KEY</code> in
              Settings → Secrets to run live executions.
            </span>
          </div>
        )}

        {/* Messages Area */}
        <div
          ref={scrollRef}
          className="flex-1 overflow-y-auto px-6 py-6 space-y-6 bg-[#000000]"
        >
          {messages.length === 0 ? (
            <div className="max-w-2xl mx-auto pt-8 pb-6">
              <p className="text-xs font-mono text-[#A0A0A0] tracking-wide mb-2">
                {activeModel} · 4 registered tools ·{" "}
                {sentryDsnConfigured ? "Sentry cloud tracing" : "Local span tracing"}
              </p>
              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#FFFFFF]">
                See Beyond Execution.
              </h1>
              <p className="mt-2.5 text-sm text-[#A0A0A0] leading-relaxed max-w-xl">
                Ask OBSYRA to calculate expressions, inspect global timezones,
                summarize text, or run live web-grounded research. Every Gemini
                hop, tool call, latency measurement, and exception is traced in
                real time.
              </p>

              <div className="mt-8 border-t border-[#262626] pt-6">
                <h2 className="text-xs font-medium text-[#A0A0A0] mb-3">
                  Try a live traced workflow
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {STARTER_PROMPTS.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      disabled={isRunning}
                      onClick={() => onSendPrompt(item.prompt)}
                      className="text-left p-4 rounded-lg bg-[#111111] hover:bg-[#181818] border border-[#262626] hover:border-[#404040] transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#A0A0A0] cursor-pointer"
                    >
                      <div className="text-sm font-medium text-[#FFFFFF]">
                        {item.label}
                      </div>
                      <p className="mt-1.5 text-xs text-[#A0A0A0] line-clamp-2 leading-relaxed">
                        {item.prompt}
                      </p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-8 border-t border-[#262626] pt-5 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                <div>
                  <div className="font-mono text-[#FFFFFF]">calculator</div>
                  <div className="text-[#707070] mt-0.5">Safe parser</div>
                </div>
                <div>
                  <div className="font-mono text-[#FFFFFF]">
                    get_current_datetime
                  </div>
                  <div className="text-[#707070] mt-0.5">IANA timezones</div>
                </div>
                <div>
                  <div className="font-mono text-[#FFFFFF]">summarize_text</div>
                  <div className="text-[#707070] mt-0.5">Compression stats</div>
                </div>
                <div>
                  <div className="font-mono text-[#FFFFFF]">basic_research</div>
                  <div className="text-[#707070] mt-0.5">Search citations</div>
                </div>
              </div>
            </div>
          ) : (
            <div className="max-w-3xl mx-auto space-y-6">
              {messages.map((msg) => {
                const isSelected =
                  msg.executionId && activeExecution?.id === msg.executionId;
                return (
                  <div
                    key={msg.id}
                    className={
                      msg.role === "user"
                        ? "flex justify-end"
                        : "flex justify-start"
                    }
                  >
                    {msg.role === "user" ? (
                      <div className="max-w-[82%] rounded-lg bg-[#181818] border border-[#333333] px-4 py-3 text-sm text-[#FFFFFF] leading-relaxed whitespace-pre-wrap">
                        {msg.content}
                      </div>
                    ) : (
                      <div
                        className={`w-full rounded-lg border px-5 py-4 transition-colors ${
                          isSelected
                            ? "bg-[#111111] border-[#525252]"
                            : "bg-[#111111] border-[#262626]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-4 pb-3 mb-3 border-b border-[#262626]">
                          <div className="flex items-center gap-2 text-xs text-[#A0A0A0]">
                            <span className="font-medium text-[#FFFFFF]">
                              OBSYRA
                            </span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                msg.status === "error"
                                  ? "text-[#FFFFFF] underline underline-offset-4 decoration-[#707070]"
                                  : msg.status === "running"
                                  ? "text-[#A0A0A0]"
                                  : "text-[#FFFFFF]"
                              }
                            >
                              {msg.status === "error"
                                ? "Failed"
                                : msg.status === "running"
                                ? "Executing"
                                : "Completed"}
                            </span>
                            {typeof msg.durationMs === "number" && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums text-[#A0A0A0]">
                                  {msg.durationMs.toLocaleString()} ms
                                </span>
                              </>
                            )}
                            {msg.tokens && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums text-[#707070]">
                                  {msg.tokens.totalTokens.toLocaleString()} tok (
                                  {msg.tokens.source === "api_reported"
                                    ? "API reported"
                                    : msg.tokens.source === "mixed"
                                    ? "mixed"
                                    : "estimated"}
                                  )
                                </span>
                              </>
                            )}
                          </div>

                          {msg.executionId && (
                            <div className="flex items-center gap-3 shrink-0 text-xs">
                              <button
                                type="button"
                                onClick={() => onSelectExecution(msg.executionId!)}
                                className="text-[#707070] hover:text-[#FFFFFF] transition-colors whitespace-nowrap cursor-pointer"
                              >
                                Show spans
                              </button>
                              <button
                                type="button"
                                onClick={() => onInspectTrace(msg.executionId!)}
                                className="text-[#A0A0A0] hover:text-[#FFFFFF] transition-colors whitespace-nowrap cursor-pointer"
                              >
                                Full trace
                              </button>
                            </div>
                          )}
                        </div>

                        {msg.error ? (
                          <div className="flex items-start gap-2.5 text-sm text-[#FFFFFF] bg-[#181818] border border-[#333333] rounded-md p-3.5">
                            <AlertCircle className="w-4 h-4 text-[#FFFFFF] shrink-0 mt-0.5" />
                            <div className="min-w-0 leading-relaxed">
                              {msg.error}
                            </div>
                          </div>
                        ) : (
                          <div className="text-sm text-[#FFFFFF] leading-relaxed whitespace-pre-wrap">
                            {msg.content}
                          </div>
                        )}

                        {/* Tool Call Results */}
                        {msg.toolCalls && msg.toolCalls.length > 0 && (
                          <div className="mt-4 pt-3.5 border-t border-[#262626] space-y-2">
                            <div className="flex items-center gap-1.5 text-xs text-[#A0A0A0]">
                              <Wrench className="w-3.5 h-3.5 text-[#707070]" />
                              <span>
                                Tool Executions ({msg.toolCalls.length})
                              </span>
                            </div>
                            <div className="divide-y divide-[#262626] border border-[#262626] rounded-md bg-[#080808]">
                              {msg.toolCalls.map((tc, idx) => {
                                const key = `${msg.id}-${tc.callId}-${idx}`;
                                const open = Boolean(expandedTools[key]);
                                return (
                                  <div key={key} className="px-3.5 py-2.5">
                                    <button
                                      type="button"
                                      onClick={() => toggleTool(key)}
                                      className="w-full flex items-center justify-between gap-3 text-left text-xs focus-visible:outline-none cursor-pointer"
                                    >
                                      <div className="flex items-center gap-2 min-w-0">
                                        {open ? (
                                          <ChevronDown className="w-3.5 h-3.5 text-[#707070] shrink-0" />
                                        ) : (
                                          <ChevronRight className="w-3.5 h-3.5 text-[#707070] shrink-0" />
                                        )}
                                        <span className="font-mono text-[#FFFFFF]">
                                          {tc.name}
                                        </span>
                                        <span className="text-[#707070] truncate font-mono">
                                          {JSON.stringify(tc.arguments)}
                                        </span>
                                      </div>
                                      <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                                        <span
                                          className={
                                            tc.status === "error"
                                              ? "text-[#FFFFFF] underline underline-offset-2 decoration-[#707070]"
                                              : "text-[#A0A0A0]"
                                          }
                                        >
                                          {tc.status === "error"
                                            ? "Error"
                                            : "OK"}
                                        </span>
                                        <span className="text-[#333333]">·</span>
                                        <span className="text-[#707070]">
                                          {tc.durationMs} ms
                                        </span>
                                      </div>
                                    </button>
                                    {open && (
                                      <pre className="mt-2.5 p-2.5 rounded bg-[#000000] border border-[#262626] text-[11px] font-mono text-[#A0A0A0] overflow-x-auto leading-relaxed">
                                        {JSON.stringify(
                                          tc.status === "error"
                                            ? {
                                                status: "error",
                                                arguments: tc.arguments,
                                                error: tc.error,
                                              }
                                            : {
                                                status: "ok",
                                                arguments: tc.arguments,
                                                output: tc.result,
                                              },
                                          null,
                                          2
                                        )}
                                      </pre>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* Grounded Citations */}
                        {msg.citations && msg.citations.length > 0 && (
                          <div className="mt-4 pt-3 border-t border-[#262626]">
                            <div className="text-xs text-[#A0A0A0] mb-2">
                              Grounded Research Sources ({msg.citations.length})
                            </div>
                            <ul className="space-y-1.5">
                              {msg.citations.map((src) => (
                                <li key={src.url} className="text-xs">
                                  <a
                                    href={src.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 text-[#FFFFFF] hover:text-[#A0A0A0] underline underline-offset-2 decoration-[#404040] break-all"
                                  >
                                    <ExternalLink className="w-3 h-3 shrink-0 text-[#707070]" />
                                    <span>{src.title}</span>
                                  </a>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Live Running Indicator */}
              {isRunning && (
                <div className="rounded-lg bg-[#111111] border border-[#333333] px-5 py-4">
                  <div className="flex items-center gap-2.5 text-sm text-[#FFFFFF]">
                    <Loader2 className="w-4 h-4 text-[#FFFFFF] animate-spin shrink-0" />
                    <span className="font-medium">
                      {liveStage || "Executing agent task..."}
                    </span>
                  </div>
                  {liveDetail && (
                    <p className="mt-1.5 ml-6.5 text-xs font-mono text-[#A0A0A0] break-all">
                      {liveDetail}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Prompt Input Composer */}
        <form
          onSubmit={handleSubmit}
          className="border-t border-[#262626] bg-[#080808] px-6 py-4"
        >
          <div className="max-w-3xl mx-auto">
            <div className="flex items-end gap-3 rounded-lg bg-[#111111] border border-[#333333] focus-within:border-[#707070] transition-colors p-2.5">
              <textarea
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask OBSYRA to calculate, check timezones, summarize text, or research a topic..."
                disabled={isRunning}
                className="flex-1 bg-transparent resize-none text-sm text-[#FFFFFF] placeholder:text-[#707070] focus:outline-none px-1.5 py-1 max-h-36"
              />
              <button
                type="submit"
                disabled={isRunning || !input.trim()}
                aria-label="Send prompt"
                className="h-9 px-4 inline-flex items-center gap-2 rounded-md bg-[#252525] hover:bg-[#383838] border border-[#333333] disabled:bg-[#181818] disabled:border-[#262626] disabled:text-[#707070] text-[#FFFFFF] text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
              >
                <span>Run Agent</span>
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px] text-[#707070]">
              <span>Press Enter to run · Shift + Enter for new line</span>
              <span className="font-mono">
                Multi-turn context active · Tool errors recovered gracefully
              </span>
            </div>
          </div>
        </form>
      </div>

      {/* Right Live Execution & Span Trace Inspector */}
      <aside className="hidden xl:flex flex-col min-h-0 bg-[#080808]">
        <div className="px-5 py-4 border-b border-[#262626] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#A0A0A0]" />
            <h2 className="text-sm font-semibold text-[#FFFFFF]">
              Execution Trace
            </h2>
          </div>
          {activeExecution && !isRunning && (
            <span className="text-xs font-mono text-[#707070] tabular-nums">
              {activeExecution.traceId.slice(0, 12)}
            </span>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {!isRunning && !activeExecution ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-[#A0A0A0]">
                Waiting for execution
              </p>
              <p className="mt-1.5 text-xs text-[#707070] leading-relaxed">
                Run a prompt on the left to observe live Sentry GenAI spans,
                tool execution timing, and measured Gemini token consumption.
              </p>
            </div>
          ) : (
            <>
              {/* Live / Selected Execution Summary Grid */}
              <div className="grid grid-cols-2 gap-3 pb-4 border-b border-[#262626] text-xs">
                <div>
                  <div className="text-[#707070]">Status</div>
                  <div
                    className={`mt-1 font-medium ${
                      isRunning
                        ? "text-[#A0A0A0]"
                        : activeExecution?.status === "error"
                        ? "text-[#FFFFFF] underline underline-offset-4 decoration-[#707070]"
                        : "text-[#FFFFFF]"
                    }`}
                  >
                    {isRunning
                      ? liveStage || "Running"
                      : activeExecution?.status === "error"
                      ? "Failed"
                      : "Succeeded"}
                  </div>
                </div>
                <div>
                  <div className="text-[#707070]">Latency</div>
                  <div className="mt-1 font-mono tabular-nums text-[#FFFFFF]">
                    {displayedDuration.toLocaleString()} ms
                  </div>
                </div>
                <div>
                  <div className="text-[#707070]">Model / Tool Spans</div>
                  <div className="mt-1 font-mono tabular-nums text-[#A0A0A0]">
                    {isRunning
                      ? `${liveSpans.length} active`
                      : `${activeExecution?.modelCalls ?? 0} model · ${
                          activeExecution?.toolCalls.length ?? 0
                        } tools`}
                  </div>
                </div>
                <div>
                  <div className="text-[#707070]">Sentry Delivery</div>
                  <div className="mt-1 font-mono text-[#A0A0A0]">
                    {sentryDsnConfigured ? "Cloud DSN" : "Local Trace"}
                  </div>
                </div>
              </div>

              {/* Token Measurement Breakdown */}
              {activeExecution && !isRunning && (
                <div className="pb-4 border-b border-[#262626]">
                  <div className="flex items-center justify-between text-xs mb-2.5">
                    <span className="font-medium text-[#A0A0A0]">
                      Token Telemetry
                    </span>
                    <span className="font-mono text-[11px] text-[#707070]">
                      {activeExecution.tokens.source === "api_reported"
                        ? "API measured"
                        : activeExecution.tokens.source === "mixed"
                        ? "Mixed (API + est.)"
                        : "Estimated"}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div className="bg-[#111111] border border-[#262626] rounded-md p-2.5">
                      <div className="text-[#707070] text-[11px]">Input</div>
                      <div className="mt-1 font-mono tabular-nums text-[#FFFFFF]">
                        {activeExecution.tokens.inputTokens.toLocaleString()}
                      </div>
                    </div>
                    <div className="bg-[#111111] border border-[#262626] rounded-md p-2.5">
                      <div className="text-[#707070] text-[11px]">Output</div>
                      <div className="mt-1 font-mono tabular-nums text-[#FFFFFF]">
                        {activeExecution.tokens.outputTokens.toLocaleString()}
                      </div>
                    </div>
                    <div className="bg-[#181818] border border-[#333333] rounded-md p-2.5">
                      <div className="text-[#A0A0A0] text-[11px]">Total</div>
                      <div className="mt-1 font-mono tabular-nums text-[#FFFFFF] font-medium">
                        {activeExecution.tokens.totalTokens.toLocaleString()}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Span Waterfall */}
              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-medium text-[#A0A0A0]">
                    Span Timeline ({displayedSpans.length})
                  </span>
                  <span className="text-[11px] text-[#707070]">
                    Click span for attributes
                  </span>
                </div>
                <SpanWaterfall
                  spans={displayedSpans}
                  totalDurationMs={displayedDuration}
                  compact
                />
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  );
};

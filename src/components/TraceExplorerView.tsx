import React from "react";
import { Download, AlertTriangle, Play, ShieldCheck, AlertCircle, RefreshCw } from "lucide-react";
import type { AnalyticsSummary, ExecutionRecord } from "../types/obsyra";
import { SpanWaterfall } from "./SpanWaterfall";

interface TraceExplorerViewProps {
  executions: ExecutionRecord[];
  selectedExecutionId: string | null;
  sentryStatus: AnalyticsSummary["sentryStatus"] | null;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onSelectExecution: (id: string) => void;
  onGoToConsole: () => void;
}

export const TraceExplorerView: React.FC<TraceExplorerViewProps> = ({
  executions,
  selectedExecutionId,
  sentryStatus,
  loading = false,
  error = null,
  onRetry,
  onSelectExecution,
  onGoToConsole,
}) => {
  const selected =
    executions.find((e) => e.id === selectedExecutionId) ?? executions[0] ?? null;

  const handleDownloadTrace = () => {
    if (!selected) return;
    const blob = new Blob([JSON.stringify(selected, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `obsyra-trace-${selected.traceId.slice(0, 12)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="h-full flex flex-col overflow-hidden bg-[#000000]">
      {/* Sentry Runtime Telemetry Header Strip */}
      <div className="px-6 py-3.5 bg-[#080808] border-b border-[#262626] flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5 text-[#A0A0A0]">
          <ShieldCheck className="w-4 h-4 text-[#FFFFFF] shrink-0" />
          <span className="text-[#FFFFFF]">
            Sentry Agent Tracing ({sentryStatus?.sdkPackage ?? "@sentry/node"})
          </span>
          <span className="text-[#333333]" aria-hidden="true">
            ·
          </span>
          <span
            className={
              sentryStatus?.dsnConfigured
                ? "text-[#FFFFFF] font-medium"
                : "text-[#A0A0A0]"
            }
          >
            {sentryStatus?.dsnConfigured
              ? `Streaming live traces to Sentry (${sentryStatus.environment})`
              : "Local OpenTelemetry Span Recorder active — set SENTRY_DSN in .env to stream to Sentry.io"}
          </span>
        </div>
        <div className="font-mono text-[#707070] tabular-nums">
          {executions.length} recorded trace{executions.length === 1 ? "" : "s"}
        </div>
      </div>

      {loading && executions.length === 0 ? (
        <div className="flex-1 flex items-center justify-center p-8 bg-[#000000]">
          <div className="max-w-md w-full rounded-lg bg-[#111111] border border-[#262626] p-8 space-y-3">
            <div className="h-5 w-48 mx-auto rounded bg-[#181818] animate-pulse" />
            <div className="h-4 w-full rounded bg-[#181818] animate-pulse" />
          </div>
        </div>
      ) : error && executions.length === 0 ? (
        <div className="flex-1 flex items-center justify-center p-8 bg-[#000000]">
          <div className="max-w-md text-center rounded-lg bg-[#111111] border border-[#262626] p-8">
            <AlertCircle className="w-5 h-5 text-[#FFFFFF] mx-auto" />
            <h2 className="mt-3 text-base font-semibold text-[#FFFFFF]">
              Unable to load execution traces
            </h2>
            <p className="mt-2 text-xs text-[#A0A0A0]">{error}</p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#252525] hover:bg-[#383838] border border-[#333333] text-[#FFFFFF] text-xs font-medium transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            )}
          </div>
        </div>
      ) : executions.length === 0 ? (
        <div className="flex-1 flex items-center justify-center p-8 bg-[#000000]">
          <div className="max-w-md text-center rounded-lg bg-[#111111] border border-[#262626] p-8">
            <h2 className="text-base font-semibold text-[#FFFFFF]">
              No Sentry traces captured yet
            </h2>
            <p className="mt-2 text-sm text-[#A0A0A0] leading-relaxed">
              Every prompt executed in OBSYRA generates a real{" "}
              <code className="font-mono text-[#FFFFFF]">gen_ai.invoke_agent</code>{" "}
              root span with nested Gemini model and tool spans.
            </p>
            <button
              type="button"
              onClick={onGoToConsole}
              className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#252525] hover:bg-[#383838] border border-[#333333] text-[#FFFFFF] text-xs font-medium transition-colors cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Open Agent Console</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)] min-h-0 overflow-hidden">
          {/* Trace List */}
          <div className="border-r border-[#262626] overflow-y-auto divide-y divide-[#262626] bg-[#080808]">
            {executions.map((exec) => {
              const active = selected?.id === exec.id;
              return (
                <button
                  key={exec.id}
                  type="button"
                  onClick={() => onSelectExecution(exec.id)}
                  className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                    active
                      ? "bg-[#181818] text-[#FFFFFF]"
                      : "hover:bg-[#111111] text-[#A0A0A0]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums">
                    <span className="text-[#FFFFFF] font-medium">
                      {exec.traceId.slice(0, 12)}
                    </span>
                    <span
                      className={
                        exec.status === "error"
                          ? "text-[#FFFFFF] underline underline-offset-2 decoration-[#707070]"
                          : "text-[#A0A0A0]"
                      }
                    >
                      {exec.status === "error" ? "Error" : "OK"}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-[#A0A0A0] line-clamp-2 leading-relaxed">
                    {exec.prompt}
                  </p>
                  <div className="mt-2 flex items-center gap-2 text-[11px] font-mono tabular-nums text-[#707070]">
                    <span>{exec.durationMs.toLocaleString()} ms</span>
                    <span>·</span>
                    <span>{exec.spans.length} spans</span>
                    <span>·</span>
                    <span>{exec.tokens.totalTokens} tok</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Trace Waterfall Detail */}
          {selected && (
            <div className="overflow-y-auto px-6 py-6 space-y-6 bg-[#000000]">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[#262626]">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#707070]">
                    <span className="text-[#FFFFFF]">
                      trace:{selected.traceId}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{selected.model}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {selected.sentryForwarded
                        ? "Forwarded to Sentry"
                        : "Recorded locally"}
                    </span>
                  </div>
                  <h1 className="mt-2 text-lg font-semibold text-[#FFFFFF] break-words">
                    {selected.prompt}
                  </h1>
                </div>

                <button
                  type="button"
                  onClick={handleDownloadTrace}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-[#252525] hover:bg-[#383838] border border-[#333333] text-xs font-medium text-[#FFFFFF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Trace JSON</span>
                </button>
              </div>

              {/* Execution Metrics Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-5 border-b border-[#262626] text-xs">
                <div>
                  <div className="text-[#707070]">Outcome</div>
                  <div
                    className={`mt-1 font-medium ${
                      selected.status === "error"
                        ? "text-[#FFFFFF] underline underline-offset-4 decoration-[#707070]"
                        : "text-[#FFFFFF]"
                    }`}
                  >
                    {selected.status === "error" ? "Failed" : "Succeeded"}
                  </div>
                </div>
                <div>
                  <div className="text-[#707070]">Total Duration</div>
                  <div className="mt-1 font-mono tabular-nums text-[#FFFFFF]">
                    {selected.durationMs.toLocaleString()} ms
                  </div>
                </div>
                <div>
                  <div className="text-[#707070]">
                    Tokens ({selected.tokens.source})
                  </div>
                  <div className="mt-1 font-mono tabular-nums text-[#FFFFFF]">
                    {selected.tokens.inputTokens} in /{" "}
                    {selected.tokens.outputTokens} out (
                    {selected.tokens.totalTokens})
                  </div>
                </div>
                <div>
                  <div className="text-[#707070]">Started At</div>
                  <div className="mt-1 font-mono tabular-nums text-[#A0A0A0]">
                    {new Date(selected.startedAt).toLocaleTimeString()}
                  </div>
                </div>
              </div>

              {selected.error && (
                <div className="rounded-md bg-[#181818] border border-[#333333] p-4 flex items-start gap-3 text-xs text-[#FFFFFF]">
                  <AlertTriangle className="w-4 h-4 text-[#FFFFFF] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-mono font-semibold text-[#FFFFFF]">
                      Captured Exception: {selected.error.type}
                    </div>
                    <p className="mt-1 text-[#A0A0A0] leading-relaxed">
                      {selected.error.message}
                    </p>
                  </div>
                </div>
              )}

              {/* Span Waterfall */}
              <section className="rounded-lg bg-[#111111] border border-[#262626] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h2 className="text-sm font-semibold text-[#FFFFFF]">
                    Span Waterfall ({selected.spans.length} spans)
                  </h2>
                  <div className="flex items-center gap-3 text-[11px] font-mono text-[#A0A0A0]">
                    <span className="text-[#FFFFFF]">Agent (white)</span>
                    <span className="text-[#333333]">·</span>
                    <span className="text-[#A0A0A0]">Gemini (grey)</span>
                    <span className="text-[#333333]">·</span>
                    <span className="text-[#707070]">Tool (dark)</span>
                    <span className="text-[#333333]">·</span>
                    <span className="text-[#A0A0A0]">Error (striped)</span>
                  </div>
                </div>
                <SpanWaterfall
                  spans={selected.spans}
                  totalDurationMs={selected.durationMs}
                />
              </section>

              {/* Tool Execution Payloads */}
              {selected.toolCalls.length > 0 && (
                <section className="rounded-lg bg-[#111111] border border-[#262626] p-5">
                  <h2 className="text-sm font-semibold text-[#FFFFFF] mb-3">
                    Tool Payloads & Results ({selected.toolCalls.length})
                  </h2>
                  <div className="space-y-4">
                    {selected.toolCalls.map((tc, index) => (
                      <div
                        key={`${tc.callId}-${index}`}
                        className="border-t border-[#262626] pt-3 first:border-t-0 first:pt-0"
                      >
                        <div className="flex items-center justify-between text-xs font-mono mb-2">
                          <span className="text-[#FFFFFF]">{tc.name}</span>
                          <span
                            className={
                              tc.status === "error"
                                ? "text-[#FFFFFF] underline underline-offset-2 decoration-[#707070]"
                                : "text-[#A0A0A0]"
                            }
                          >
                            {tc.status.toUpperCase()} · {tc.durationMs} ms
                          </span>
                        </div>
                        <pre className="p-3 rounded-md bg-[#080808] border border-[#262626] text-[11px] font-mono text-[#A0A0A0] overflow-x-auto leading-relaxed">
                          {JSON.stringify(
                            {
                              arguments: tc.arguments,
                              ...(tc.status === "error"
                                ? { error: tc.error }
                                : { result: tc.result }),
                            },
                            null,
                            2
                          )}
                        </pre>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

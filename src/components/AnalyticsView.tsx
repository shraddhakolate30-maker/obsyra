import React, { useMemo, useState } from "react";
import { Search, ArrowUpRight, Play, AlertCircle, RefreshCw } from "lucide-react";
import type { AnalyticsSummary, ExecutionRecord } from "../types/obsyra";

interface AnalyticsViewProps {
  summary: AnalyticsSummary | null;
  executions: ExecutionRecord[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onInspectTrace: (executionId: string) => void;
  onGoToConsole: () => void;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  summary,
  executions,
  loading = false,
  error = null,
  onRetry,
  onInspectTrace,
  onGoToConsole,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "success" | "error">("all");

  const filteredExecutions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return executions.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.prompt.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        item.traceId.toLowerCase().includes(q) ||
        item.toolCalls.some((t) => t.name.toLowerCase().includes(q))
      );
    });
  }, [executions, searchQuery, statusFilter]);

  if (loading && !summary) {
    return (
      <div className="h-full overflow-y-auto px-6 py-10 bg-[#000000]">
        <div className="max-w-3xl mx-auto space-y-4">
          <div className="h-6 w-48 rounded bg-[#181818] animate-pulse" />
          <div className="h-4 w-80 rounded bg-[#111111] animate-pulse" />
          <div className="h-32 w-full rounded-lg bg-[#111111] border border-[#262626] animate-pulse" />
        </div>
      </div>
    );
  }

  if (error && !summary) {
    return (
      <div className="h-full overflow-y-auto px-6 py-10 bg-[#000000]">
        <div className="max-w-3xl mx-auto rounded-lg bg-[#111111] border border-[#262626] p-8 text-center">
          <AlertCircle className="w-5 h-5 text-[#FFFFFF] mx-auto" />
          <h2 className="mt-3 text-base font-medium text-[#FFFFFF]">
            Unable to load analytics
          </h2>
          <p className="mt-2 text-xs text-[#A0A0A0]">{error}</p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#252525] hover:bg-[#383838] border border-[#333333] text-xs font-medium text-[#FFFFFF] transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  if (!summary || summary.totalExecutions === 0) {
    return (
      <div className="h-full overflow-y-auto px-6 py-10 bg-[#000000]">
        <div className="max-w-3xl mx-auto">
          <h1 className="text-xl font-semibold text-[#FFFFFF]">
            Execution Analytics
          </h1>
          <p className="mt-1.5 text-sm text-[#A0A0A0]">
            OBSYRA never fabricates telemetry. Metrics populate from real Gemini
            and tool runs executed in your workspace.
          </p>

          <div className="mt-8 rounded-lg bg-[#111111] border border-[#262626] p-8 text-center">
            <h2 className="text-base font-medium text-[#FFFFFF]">
              No executions recorded yet
            </h2>
            <p className="mt-2 text-sm text-[#A0A0A0] max-w-md mx-auto leading-relaxed">
              Run your first prompt in the Agent Console to capture live latency,
              success and failure counts, tool invocation timing, and API-reported
              token consumption.
            </p>
            <button
              type="button"
              onClick={onGoToConsole}
              className="mt-6 inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#252525] hover:bg-[#383838] border border-[#333333] text-[#FFFFFF] text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Run First Prompt</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const maxLatency = Math.max(
    1,
    ...summary.recentLatencySeries.map((point) => point.durationMs)
  );
  const apiPct =
    summary.totalTokens > 0
      ? Math.round((summary.apiReportedTokens / summary.totalTokens) * 100)
      : 0;

  return (
    <div className="h-full overflow-y-auto px-6 py-6 bg-[#000000]">
      <div className="max-w-6xl mx-auto space-y-6">
        <div>
          <h1 className="text-xl font-semibold text-[#FFFFFF]">
            Execution Analytics
          </h1>
          <p className="mt-1 text-xs text-[#A0A0A0]">
            Real measurements captured from live runs · Model{" "}
            <span className="font-mono text-[#FFFFFF]">
              {summary.geminiStatus.activeModel}
            </span>{" "}
            · Sentry{" "}
            <span className="text-[#FFFFFF]">
              {summary.sentryStatus.dsnConfigured
                ? `connected (${summary.sentryStatus.forwardedCount} traces forwarded)`
                : "local span recorder"}
            </span>
            {summary.storageStatus && (
              <>
                {" "}
                · Storage{" "}
                <span className="font-mono text-[#FFFFFF]">
                  {summary.storageStatus.persistent
                    ? "SQLite"
                    : "memory fallback"}
                </span>
              </>
            )}
          </p>
        </div>

        {error && (
          <div className="rounded-lg bg-[#181818] border border-[#333333] px-4 py-3 flex items-center justify-between gap-3 text-xs text-[#FFFFFF]">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span className="text-[#A0A0A0]">{error}</span>
            </div>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="text-xs text-[#FFFFFF] underline underline-offset-4 cursor-pointer shrink-0"
              >
                Retry
              </button>
            )}
          </div>
        )}

        {/* 4-Column Flat KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 rounded-lg bg-[#111111] border border-[#262626] divide-y sm:divide-y-0 sm:divide-x divide-[#262626]">
          <div className="p-5">
            <div className="text-xs text-[#A0A0A0]">Total Executions</div>
            <div className="mt-2 text-2xl font-mono font-semibold tabular-nums text-[#FFFFFF]">
              {summary.totalExecutions.toLocaleString()}
            </div>
            <div className="mt-1.5 text-xs text-[#707070] font-mono tabular-nums">
              {summary.successfulExecutions} succeeded ·{" "}
              {summary.failedExecutions} failed
            </div>
          </div>

          <div className="p-5">
            <div className="text-xs text-[#A0A0A0]">Success Rate</div>
            <div className="mt-2 text-2xl font-mono font-semibold tabular-nums text-[#FFFFFF]">
              {summary.successRatePct.toFixed(1)}%
            </div>
            <div className="mt-1.5 text-xs text-[#707070]">
              {summary.failedExecutions === 0
                ? "Zero unhandled failures"
                : `${summary.failedExecutions} error trace${
                    summary.failedExecutions > 1 ? "s" : ""
                  } captured`}
            </div>
          </div>

          <div className="p-5">
            <div className="text-xs text-[#A0A0A0]">Average Latency</div>
            <div className="mt-2 text-2xl font-mono font-semibold tabular-nums text-[#FFFFFF]">
              {summary.avgResponseTimeMs.toLocaleString()} ms
            </div>
            <div className="mt-1.5 text-xs text-[#707070] font-mono tabular-nums">
              P95 {summary.p95ResponseTimeMs.toLocaleString()} ms
            </div>
          </div>

          <div className="p-5">
            <div className="text-xs text-[#A0A0A0]">Total Tokens</div>
            <div className="mt-2 text-2xl font-mono font-semibold tabular-nums text-[#FFFFFF]">
              {summary.totalTokens.toLocaleString()}
            </div>
            <div className="mt-1.5 text-xs text-[#707070] font-mono tabular-nums">
              {summary.apiReportedTokens.toLocaleString()} API ·{" "}
              {summary.estimatedTokens.toLocaleString()} est.
            </div>
          </div>
        </div>

        {/* Charts Row */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Latency Series */}
          <section className="lg:col-span-7 rounded-lg bg-[#111111] border border-[#262626] p-5">
            <div className="flex items-center justify-between gap-4 mb-4">
              <div>
                <h2 className="text-sm font-semibold text-[#FFFFFF]">
                  Response Latency per Execution
                </h2>
                <p className="text-xs text-[#707070] mt-0.5">
                  Wall-clock duration across the last{" "}
                  {summary.recentLatencySeries.length} recorded run
                  {summary.recentLatencySeries.length === 1 ? "" : "s"}
                </p>
              </div>
              <div className="text-xs font-mono text-[#A0A0A0] tabular-nums">
                Peak {maxLatency.toLocaleString()} ms
              </div>
            </div>

            <div className="h-44 flex items-end gap-2 pt-4 pb-2 border-b border-[#262626]">
              {summary.recentLatencySeries.map((pt) => {
                const heightPct = Math.max(
                  6,
                  Math.round((pt.durationMs / maxLatency) * 100)
                );
                return (
                  <button
                    key={pt.id}
                    type="button"
                    onClick={() => onInspectTrace(pt.id)}
                    title={`${pt.id} · ${pt.durationMs} ms · ${pt.tokens} tokens (${pt.status})`}
                    className="flex-1 h-full flex flex-col justify-end items-center group focus-visible:outline-none cursor-pointer"
                  >
                    <div
                      className={`w-full max-w-[34px] rounded-t-sm transition-colors ${
                        pt.status === "error"
                          ? "mono-error-stripe border border-[#A0A0A0]"
                          : "bg-[#A0A0A0] group-hover:bg-[#FFFFFF]"
                      }`}
                      style={{ height: `${heightPct}%` }}
                    />
                  </button>
                );
              })}
            </div>
            <div className="mt-2.5 flex items-center justify-between text-[11px] font-mono text-[#707070]">
              <span>Oldest recorded</span>
              <span>Solid: ok · Striped: error</span>
              <span>Latest</span>
            </div>
          </section>

          {/* Tool Usage & Token Honesty Audit */}
          <section className="lg:col-span-5 rounded-lg bg-[#111111] border border-[#262626] p-5 flex flex-col justify-between gap-5">
            <div>
              <h2 className="text-sm font-semibold text-[#FFFFFF]">
                Tool Execution Breakdown
              </h2>
              <p className="text-xs text-[#707070] mt-0.5">
                Real tool calls invoked by Gemini
              </p>

              {summary.toolUsageBreakdown.length === 0 ? (
                <p className="mt-4 text-xs text-[#707070]">
                  No tool calls invoked yet. Try a calculation, timezone,
                  summary, or research query.
                </p>
              ) : (
                <div className="mt-4 divide-y divide-[#262626]">
                  {summary.toolUsageBreakdown.map((tool) => (
                    <div
                      key={tool.name}
                      className="py-2.5 flex items-center justify-between text-xs"
                    >
                      <span className="font-mono text-[#FFFFFF]">
                        {tool.name}
                      </span>
                      <div className="flex items-center gap-3 font-mono tabular-nums text-[#A0A0A0]">
                        <span>{tool.calls} calls</span>
                        <span className="text-[#333333]">·</span>
                        <span>{tool.avgDurationMs} ms avg</span>
                        {tool.errors > 0 && (
                          <>
                            <span className="text-[#333333]">·</span>
                            <span className="text-[#FFFFFF] underline underline-offset-2 decoration-[#707070]">
                              {tool.errors} err
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Measurement Honesty Meter */}
            <div className="pt-4 border-t border-[#262626]">
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="text-[#A0A0A0] font-medium">
                  Token Measurement Source
                </span>
                <span className="font-mono tabular-nums text-[#FFFFFF]">
                  {apiPct}% API reported
                </span>
              </div>
              <div className="h-2 w-full rounded-sm bg-[#181818] overflow-hidden flex border border-[#262626]">
                <div
                  className="bg-[#FFFFFF] h-full"
                  style={{ width: `${apiPct}%` }}
                />
                <div
                  className="bg-[#525252] h-full"
                  style={{ width: `${Math.max(0, 100 - apiPct)}%` }}
                />
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] font-mono tabular-nums text-[#707070]">
                <span>
                  Input {summary.inputTokens.toLocaleString()} · Output{" "}
                  {summary.outputTokens.toLocaleString()}
                </span>
                <span>
                  Est. {summary.estimatedTokens.toLocaleString()}
                </span>
              </div>
            </div>
          </section>
        </div>

        {/* Execution History Data Grid */}
        <section className="rounded-lg bg-[#111111] border border-[#262626] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#262626] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#FFFFFF]">
                Execution History
              </h2>
              <p className="text-xs text-[#707070] mt-0.5">
                {filteredExecutions.length} of {executions.length} runs shown
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#707070] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter prompts, tools, IDs..."
                  className="h-8 pl-8 pr-3 rounded-md bg-[#080808] border border-[#333333] text-xs text-[#FFFFFF] placeholder:text-[#707070] focus:outline-none focus:border-[#707070] w-56"
                />
              </div>

              <div className="flex items-center gap-1 p-0.5 bg-[#080808] border border-[#262626] rounded-md">
                {(["all", "success", "error"] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setStatusFilter(status)}
                    className={`px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap cursor-pointer ${
                      statusFilter === status
                        ? "bg-[#252525] text-[#FFFFFF] font-medium"
                        : "text-[#707070] hover:text-[#FFFFFF]"
                    }`}
                  >
                    {status === "all"
                      ? "All"
                      : status === "success"
                      ? "Succeeded"
                      : "Failed"}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#262626] text-[#707070] font-medium bg-[#080808]">
                  <th className="py-2.5 px-5">Execution</th>
                  <th className="py-2.5 px-3">Prompt</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Tools</th>
                  <th className="py-2.5 px-3 text-right">Latency</th>
                  <th className="py-2.5 px-3 text-right">Tokens</th>
                  <th className="py-2.5 px-5 text-right">Trace</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#262626]">
                {filteredExecutions.map((exec) => (
                  <tr
                    key={exec.id}
                    onClick={() => onInspectTrace(exec.id)}
                    className="hover:bg-[#181818] transition-colors cursor-pointer"
                  >
                    <td className="py-3 px-5 font-mono text-[#A0A0A0] whitespace-nowrap">
                      {exec.id}
                    </td>
                    <td className="py-3 px-3 text-[#FFFFFF] max-w-xs truncate">
                      {exec.prompt}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={
                          exec.status === "error"
                            ? "text-[#FFFFFF] font-medium underline underline-offset-4 decoration-[#707070]"
                            : "text-[#A0A0A0] font-medium"
                        }
                      >
                        {exec.status === "error" ? "Failed" : "Succeeded"}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#A0A0A0]">
                      {exec.toolCalls.length}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#FFFFFF] whitespace-nowrap">
                      {exec.durationMs.toLocaleString()} ms
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#A0A0A0] whitespace-nowrap">
                      {exec.tokens.totalTokens.toLocaleString()}{" "}
                      <span className="text-[#707070]">
                        ({exec.tokens.source === "api_reported" ? "API" : "est"})
                      </span>
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 text-[#A0A0A0] hover:text-[#FFFFFF] font-medium">
                        <span>Inspect</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
};

import React, { useCallback, useEffect, useState } from "react";
import {
  RefreshCw,
  ArrowUpRight,
  Terminal,
  BarChart3,
  GitBranch,
  Code2,
  Settings,
  AlertCircle,
  Play,
} from "lucide-react";
import type { AnalyticsSummary, ExecutionRecord, StorageStatus } from "../types/obsyra";

export type DashboardTargetView =
  | "dashboard"
  | "console"
  | "analytics"
  | "traces"
  | "blueprint"
  | "settings";

interface HealthSnapshot {
  status: string;
  product: string;
  geminiConfigured: boolean;
  activeModel: string;
  sentryDsnConfigured: boolean;
  sentryEnvironment: string;
  storage?: StorageStatus;
}

interface DashboardViewProps {
  analytics: AnalyticsSummary | null;
  executions: ExecutionRecord[];
  onRefreshTelemetry: () => Promise<void>;
  onNavigate: (view: DashboardTargetView) => void;
  onInspectTrace: (executionId: string) => void;
}

const QUICK_LINKS: Array<{
  id: Exclude<DashboardTargetView, "dashboard">;
  label: string;
  description: string;
  icon: React.FC<{ className?: string }>;
}> = [
  {
    id: "console",
    label: "Agent Console",
    description: "Run traced prompts with live tools",
    icon: Terminal,
  },
  {
    id: "analytics",
    label: "Analytics",
    description: "Detailed latency, tokens, and filters",
    icon: BarChart3,
  },
  {
    id: "traces",
    label: "Trace Explorer",
    description: "Inspect span waterfalls and payloads",
    icon: GitBranch,
  },
  {
    id: "blueprint",
    label: "Python Blueprint",
    description: "Reference Streamlit + Sentry modules",
    icon: Code2,
  },
  {
    id: "settings",
    label: "Settings",
    description: "Preferences and read-only status",
    icon: Settings,
  },
];

export const DashboardView: React.FC<DashboardViewProps> = ({
  analytics,
  executions,
  onRefreshTelemetry,
  onNavigate,
  onInspectTrace,
}) => {
  const [health, setHealth] = useState<HealthSnapshot | null>(null);
  const [healthLatencyMs, setHealthLatencyMs] = useState<number | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    setApiError(null);
    const start = performance.now();
    try {
      const [healthRes] = await Promise.all([
        fetch("/api/health", { cache: "no-store" }),
        onRefreshTelemetry(),
      ]);
      const elapsed = Math.max(1, Math.round(performance.now() - start));
      if (!healthRes.ok) {
        throw new Error(`Health check returned HTTP ${healthRes.status}.`);
      }
      const data: HealthSnapshot = await healthRes.json();
      setHealth(data);
      setHealthLatencyMs(elapsed);
      setLastCheckedAt(new Date().toLocaleTimeString());
    } catch (err) {
      setHealth(null);
      setHealthLatencyMs(null);
      setApiError(
        err instanceof Error ? err.message : "Failed to load dashboard status."
      );
    } finally {
      setRefreshing(false);
    }
  }, [onRefreshTelemetry]);

  useEffect(() => {
    handleRefresh();
  }, [handleRefresh]);

  const totalExecutions = analytics?.totalExecutions ?? 0;
  const successfulExecutions = analytics?.successfulExecutions ?? 0;
  const failedExecutions = analytics?.failedExecutions ?? 0;
  const successRatePct = analytics?.successRatePct ?? 0;
  const avgResponseTimeMs = analytics?.avgResponseTimeMs ?? 0;
  const totalTokens = analytics?.totalTokens ?? 0;
  const apiReportedTokens = analytics?.apiReportedTokens ?? 0;
  const estimatedTokens = analytics?.estimatedTokens ?? 0;
  const forwardedCount = analytics?.sentryStatus.forwardedCount ?? 0;

  const sentryConfigured =
    health?.sentryDsnConfigured ?? analytics?.sentryStatus.dsnConfigured ?? false;
  const sentryEnvironment =
    health?.sentryEnvironment ?? analytics?.sentryStatus.environment ?? "development";
  const geminiConfigured =
    health?.geminiConfigured ?? analytics?.geminiStatus.apiKeyConfigured ?? false;
  const activeModel =
    health?.activeModel ?? analytics?.geminiStatus.activeModel ?? "Unavailable";
  const storageStatus = health?.storage ?? analytics?.storageStatus ?? null;

  const recentExecutions = executions.slice(0, 5);
  const toolBreakdown = analytics?.toolUsageBreakdown ?? [];
  const maxToolCalls = Math.max(1, ...toolBreakdown.map((t) => t.calls));

  return (
    <div className="h-full overflow-y-auto px-6 py-6 bg-[#000000]">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Top Overview Heading */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-[#FFFFFF]">Dashboard</h1>
            <p className="mt-1 text-xs text-[#A0A0A0]">
              See Beyond Execution. · High-level operational overview powered by
              live session telemetry.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-[#181818] hover:bg-[#252525] border border-[#333333] text-xs font-medium text-[#A0A0A0] hover:text-[#FFFFFF] transition-colors whitespace-nowrap disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`}
              />
              <span>{refreshing ? "Refreshing..." : "Refresh"}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate("console")}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-[#252525] hover:bg-[#383838] border border-[#333333] text-xs font-medium text-[#FFFFFF] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Run Agent</span>
            </button>
          </div>
        </div>

        {/* API Error Notice */}
        {apiError && (
          <div className="rounded-lg bg-[#181818] border border-[#333333] px-4 py-3 flex items-start gap-2.5 text-xs text-[#FFFFFF]">
            <AlertCircle className="w-4 h-4 text-[#FFFFFF] shrink-0 mt-0.5" />
            <div>
              <span className="font-medium">Unable to reach backend API:</span>{" "}
              <span className="text-[#A0A0A0]">{apiError}</span>
            </div>
          </div>
        )}

        {/* 8-Metric Overview Grid */}
        <section
          aria-label="Key metrics"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 rounded-lg bg-[#111111] border border-[#262626] overflow-hidden"
        >
          <div className="p-5 border-b border-[#262626] sm:border-r">
            <div className="text-xs text-[#A0A0A0]">Total Executions</div>
            <div className="mt-2 text-2xl font-mono font-semibold tabular-nums text-[#FFFFFF]">
              {totalExecutions.toLocaleString()}
            </div>
            <div className="mt-1.5 text-xs text-[#707070]">
              {storageStatus?.persistent
                ? "Persisted in SQLite"
                : "Recorded in current server session"}
            </div>
          </div>

          <div className="p-5 border-b border-[#262626] lg:border-r">
            <div className="text-xs text-[#A0A0A0]">Successful Executions</div>
            <div className="mt-2 text-2xl font-mono font-semibold tabular-nums text-[#FFFFFF]">
              {successfulExecutions.toLocaleString()}
            </div>
            <div className="mt-1.5 text-xs text-[#707070]">
              Completed without fatal error
            </div>
          </div>

          <div className="p-5 border-b border-[#262626] sm:border-r">
            <div className="text-xs text-[#A0A0A0]">Failed Executions</div>
            <div className="mt-2 text-2xl font-mono font-semibold tabular-nums text-[#FFFFFF]">
              {failedExecutions.toLocaleString()}
            </div>
            <div className="mt-1.5 text-xs text-[#707070]">
              {failedExecutions === 0
                ? "Zero failed runs"
                : "Inspect failures in Trace Explorer"}
            </div>
          </div>

          <div className="p-5 border-b border-[#262626]">
            <div className="text-xs text-[#A0A0A0]">Success Rate</div>
            <div className="mt-2 text-2xl font-mono font-semibold tabular-nums text-[#FFFFFF]">
              {totalExecutions > 0 ? `${successRatePct.toFixed(1)}%` : "—"}
            </div>
            <div className="mt-1.5 text-xs text-[#707070]">
              {totalExecutions > 0
                ? `${successfulExecutions} of ${totalExecutions} runs`
                : "Awaiting first execution"}
            </div>
          </div>

          <div className="p-5 border-b lg:border-b-0 border-[#262626] sm:border-r">
            <div className="text-xs text-[#A0A0A0]">Average Latency</div>
            <div className="mt-2 text-2xl font-mono font-semibold tabular-nums text-[#FFFFFF]">
              {totalExecutions > 0
                ? `${avgResponseTimeMs.toLocaleString()} ms`
                : "—"}
            </div>
            <div className="mt-1.5 text-xs text-[#707070] font-mono tabular-nums">
              {totalExecutions > 0
                ? `P95 ${(analytics?.p95ResponseTimeMs ?? 0).toLocaleString()} ms`
                : "Measured wall-clock duration"}
            </div>
          </div>

          <div className="p-5 border-b lg:border-b-0 border-[#262626] lg:border-r">
            <div className="text-xs text-[#A0A0A0]">Total Tokens</div>
            <div className="mt-2 text-2xl font-mono font-semibold tabular-nums text-[#FFFFFF]">
              {totalTokens.toLocaleString()}
            </div>
            <div className="mt-1.5 text-xs text-[#707070] font-mono tabular-nums">
              {totalTokens > 0
                ? `${apiReportedTokens.toLocaleString()} API · ${estimatedTokens.toLocaleString()} est.`
                : "No token usage yet"}
            </div>
          </div>

          <div className="p-5 border-b sm:border-b-0 border-[#262626] sm:border-r">
            <div className="text-xs text-[#A0A0A0]">Sentry Delivery</div>
            <div className="mt-2 text-base font-mono font-semibold text-[#FFFFFF] leading-8 truncate">
              {refreshing && !health && !analytics
                ? "Checking..."
                : sentryConfigured
                ? `Cloud DSN (${sentryEnvironment})`
                : "Local Trace"}
            </div>
            <div className="mt-1.5 text-xs text-[#707070] font-mono tabular-nums">
              {sentryConfigured
                ? `${forwardedCount.toLocaleString()} forwarded outbound`
                : "Local spans only (no DSN)"}
            </div>
          </div>

          <div className="p-5">
            <div className="text-xs text-[#A0A0A0]">Active Gemini Model</div>
            <div className="mt-2 text-base font-mono font-semibold text-[#FFFFFF] leading-8 truncate">
              {activeModel}
            </div>
            <div className="mt-1.5 text-xs text-[#707070]">
              {geminiConfigured ? "API key configured" : "API key missing"}
            </div>
          </div>
        </section>

        {/* Main 2-Column Overview Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Recent Executions */}
          <section className="lg:col-span-7 rounded-lg bg-[#111111] border border-[#262626] overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-[#262626] flex items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-[#FFFFFF]">
                  Recent Executions
                </h2>
                <p className="text-xs text-[#707070] mt-0.5">
                  Latest {recentExecutions.length} recorded run
                  {recentExecutions.length === 1 ? "" : "s"} (
                  {storageStatus?.persistent ? "SQLite history" : "local session history"})
                </p>
              </div>
              {executions.length > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigate("analytics")}
                  className="text-xs text-[#A0A0A0] hover:text-[#FFFFFF] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                >
                  <span>View Analytics</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {recentExecutions.length === 0 ? (
              <div className="p-8 text-center flex-1 flex flex-col items-center justify-center">
                <p className="text-sm font-medium text-[#FFFFFF]">
                  No executions recorded yet
                </p>
                <p className="mt-1.5 text-xs text-[#707070] max-w-sm leading-relaxed">
                  OBSYRA never displays fabricated records. Run a prompt in the
                  Agent Console to populate live executions, latency, and token
                  counts here.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate("console")}
                  className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#252525] hover:bg-[#383838] border border-[#333333] text-xs font-medium text-[#FFFFFF] transition-colors cursor-pointer"
                >
                  <Terminal className="w-3.5 h-3.5" />
                  <span>Open Agent Console</span>
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#262626]">
                {recentExecutions.map((exec) => {
                  const uniqueTools = Array.from(
                    new Set(exec.toolCalls.map((t) => t.name))
                  );
                  return (
                    <button
                      key={exec.id}
                      type="button"
                      onClick={() => onInspectTrace(exec.id)}
                      className="w-full text-left px-5 py-3.5 hover:bg-[#181818] transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 min-w-0 text-xs font-mono">
                          <span className="text-[#FFFFFF] font-medium whitespace-nowrap">
                            {exec.id}
                          </span>
                          <span className="text-[#333333]" aria-hidden="true">
                            ·
                          </span>
                          <span
                            className={
                              exec.status === "error"
                                ? "text-[#FFFFFF] underline underline-offset-4 decoration-[#707070]"
                                : "text-[#A0A0A0]"
                            }
                          >
                            {exec.status === "error" ? "Failed" : "Succeeded"}
                          </span>
                        </div>
                        <div className="text-xs font-mono tabular-nums text-[#FFFFFF] whitespace-nowrap shrink-0">
                          {exec.durationMs.toLocaleString()} ms
                        </div>
                      </div>

                      <p className="mt-1.5 text-xs text-[#FFFFFF] truncate">
                        {exec.prompt}
                      </p>

                      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-mono tabular-nums text-[#707070]">
                        <span>
                          Tools:{" "}
                          {uniqueTools.length > 0
                            ? `${exec.toolCalls.length} (${uniqueTools.join(", ")})`
                            : "0"}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {exec.tokens.totalTokens.toLocaleString()} tok (
                          {exec.tokens.source === "api_reported"
                            ? "API"
                            : exec.tokens.source === "mixed"
                            ? "mixed"
                            : "est."}
                          )
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {exec.sentryForwarded
                            ? "Forwarded to Sentry"
                            : "Local trace"}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Right Column: Tool Usage Summary & System Health */}
          <div className="lg:col-span-5 space-y-6">
            {/* Tool Usage Summary */}
            <section className="rounded-lg bg-[#111111] border border-[#262626] p-5">
              <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-[#262626]">
                <div>
                  <h2 className="text-sm font-semibold text-[#FFFFFF]">
                    Tool Usage Summary
                  </h2>
                  <p className="text-xs text-[#707070] mt-0.5">
                    Real tool invocations recorded this session
                  </p>
                </div>
                {toolBreakdown.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onNavigate("analytics")}
                    className="text-xs text-[#A0A0A0] hover:text-[#FFFFFF] whitespace-nowrap cursor-pointer"
                  >
                    Details
                  </button>
                )}
              </div>

              {toolBreakdown.length === 0 ? (
                <p className="pt-4 text-xs text-[#707070] leading-relaxed">
                  No tool calls recorded yet. Try a calculation, timezone,
                  summarization, or research prompt in the Agent Console.
                </p>
              ) : (
                <div className="pt-3 space-y-3.5">
                  {toolBreakdown.map((tool) => {
                    const widthPct = Math.max(
                      6,
                      Math.round((tool.calls / maxToolCalls) * 100)
                    );
                    return (
                      <div key={tool.name} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-3 text-xs">
                          <span className="font-mono text-[#FFFFFF] truncate">
                            {tool.name}
                          </span>
                          <span className="font-mono tabular-nums text-[#A0A0A0] whitespace-nowrap shrink-0">
                            {tool.calls} call{tool.calls === 1 ? "" : "s"} ·{" "}
                            {tool.avgDurationMs} ms
                            {tool.errors > 0 ? ` · ${tool.errors} err` : ""}
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-[#181818] rounded-sm overflow-hidden">
                          <div
                            className="h-full bg-[#A0A0A0] rounded-sm"
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* System Health Overview */}
            <section className="rounded-lg bg-[#111111] border border-[#262626] p-5">
              <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-[#262626]">
                <div>
                  <h2 className="text-sm font-semibold text-[#FFFFFF]">
                    System Health
                  </h2>
                  <p className="text-xs text-[#707070] mt-0.5">
                    Live status from <span className="font-mono">/api/health</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate("settings")}
                  className="text-xs text-[#A0A0A0] hover:text-[#FFFFFF] whitespace-nowrap cursor-pointer"
                >
                  Settings
                </button>
              </div>

              <dl className="divide-y divide-[#262626] text-xs">
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-[#707070]">Backend API</dt>
                  <dd className="font-mono text-[#FFFFFF]">
                    {refreshing && !health
                      ? "Checking..."
                      : apiError
                      ? "Unreachable"
                      : health?.status === "ok"
                      ? "OK"
                      : "Unknown"}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-[#707070]">Health Latency</dt>
                  <dd className="font-mono tabular-nums text-[#FFFFFF]">
                    {healthLatencyMs !== null ? `${healthLatencyMs} ms` : "—"}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-[#707070]">GEMINI_API_KEY</dt>
                  <dd className="font-mono text-[#A0A0A0]">
                    {geminiConfigured ? "Configured" : "Not Configured"}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-[#707070]">SENTRY_DSN</dt>
                  <dd className="font-mono text-[#A0A0A0]">
                    {sentryConfigured ? "Configured" : "Not Configured"}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-[#707070]">Storage</dt>
                  <dd className="font-mono text-[#A0A0A0]">
                    {storageStatus?.persistent
                      ? `SQLite (v${storageStatus.schemaVersion})`
                      : storageStatus?.engine === "memory-fallback"
                      ? "Memory fallback"
                      : "Checking..."}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-[#707070]">Last Checked</dt>
                  <dd className="font-mono tabular-nums text-[#707070]">
                    {lastCheckedAt ?? "—"}
                  </dd>
                </div>
              </dl>
            </section>
          </div>
        </div>

        {/* Quick Navigation */}
        <section aria-label="Quick navigation">
          <h2 className="text-xs font-medium text-[#A0A0A0] mb-3">
            Quick Navigation
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {QUICK_LINKS.map((link) => {
              const Icon = link.icon;
              return (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => onNavigate(link.id)}
                  className="text-left p-4 rounded-lg bg-[#111111] hover:bg-[#181818] border border-[#262626] hover:border-[#333333] transition-colors cursor-pointer group"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Icon className="w-4 h-4 text-[#707070] group-hover:text-[#FFFFFF] shrink-0" />
                    <ArrowUpRight className="w-3.5 h-3.5 text-[#707070] group-hover:text-[#FFFFFF] shrink-0" />
                  </div>
                  <div className="mt-3 text-sm font-medium text-[#FFFFFF]">
                    {link.label}
                  </div>
                  <p className="mt-1 text-xs text-[#707070] leading-relaxed">
                    {link.description}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};

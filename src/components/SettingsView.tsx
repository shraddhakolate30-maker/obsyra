import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw, RotateCcw, Code2, AlertCircle } from "lucide-react";
import type { AnalyticsSummary, StorageStatus } from "../types/obsyra";

export type SettingsTargetView =
  | "dashboard"
  | "console"
  | "analytics"
  | "traces"
  | "blueprint"
  | "settings";

export interface ObsyraPreferences {
  defaultView: SettingsTargetView;
  reducedMotion: boolean;
}

export const DEFAULT_PREFERENCES: ObsyraPreferences = {
  defaultView: "dashboard",
  reducedMotion: false,
};

interface HealthSnapshot {
  status: string;
  product: string;
  geminiConfigured: boolean;
  activeModel: string;
  sentryDsnConfigured: boolean;
  sentryEnvironment: string;
  storage?: StorageStatus;
}

interface SettingsViewProps {
  analytics: AnalyticsSummary | null;
  preferences: ObsyraPreferences;
  onUpdatePreferences: (next: ObsyraPreferences) => void;
  onResetPreferences: () => void;
  onRefreshTelemetry: () => Promise<void>;
  onNavigate: (view: SettingsTargetView) => void;
}

const REGISTERED_TOOLS = [
  { name: "calculator", detail: "Safe expression parser (no eval)" },
  { name: "get_current_datetime", detail: "IANA timezone & day offset lookup" },
  { name: "summarize_text", detail: "Gemini summary with compression metrics" },
  { name: "basic_research", detail: "Google Search grounded citations" },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  analytics,
  preferences,
  onUpdatePreferences,
  onResetPreferences,
  onRefreshTelemetry,
  onNavigate,
}) => {
  const [health, setHealth] = useState<HealthSnapshot | null>(null);
  const [healthLatencyMs, setHealthLatencyMs] = useState<number | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [checking, setChecking] = useState(true);
  const [healthError, setHealthError] = useState<string | null>(null);

  const runHealthCheck = useCallback(async () => {
    setChecking(true);
    setHealthError(null);
    const start = performance.now();
    try {
      const [res] = await Promise.all([
        fetch("/api/health", { cache: "no-store" }),
        onRefreshTelemetry(),
      ]);
      const elapsed = Math.max(1, Math.round(performance.now() - start));
      if (!res.ok) {
        throw new Error(`Health endpoint returned HTTP ${res.status}.`);
      }
      const data: HealthSnapshot = await res.json();
      setHealth(data);
      setHealthLatencyMs(elapsed);
      setLastCheckedAt(new Date().toLocaleTimeString());
    } catch (err) {
      setHealth(null);
      setHealthLatencyMs(null);
      setHealthError(
        err instanceof Error ? err.message : "Unable to reach backend API."
      );
    } finally {
      setChecking(false);
    }
  }, [onRefreshTelemetry]);

  useEffect(() => {
    runHealthCheck();
  }, [runHealthCheck]);

  const geminiConfigured =
    health?.geminiConfigured ?? analytics?.geminiStatus.apiKeyConfigured ?? false;
  const activeModel =
    health?.activeModel ?? analytics?.geminiStatus.activeModel ?? "Unavailable";
  const sentryConfigured =
    health?.sentryDsnConfigured ?? analytics?.sentryStatus.dsnConfigured ?? false;
  const sentryEnvironment =
    health?.sentryEnvironment ?? analytics?.sentryStatus.environment ?? "development";
  const sentrySdk = analytics?.sentryStatus.sdkPackage ?? "@sentry/node";
  const forwardedCount = analytics?.sentryStatus.forwardedCount ?? 0;

  return (
    <div className="h-full overflow-y-auto px-6 py-6 bg-[#000000]">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Page Heading */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-[#FFFFFF]">Settings</h1>
            <p className="mt-1 text-xs text-[#A0A0A0]">
              Workspace preferences and read-only runtime status · Secrets remain
              strictly server-side and are never displayed here.
            </p>
          </div>
          <button
            type="button"
            onClick={runHealthCheck}
            disabled={checking}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-[#252525] hover:bg-[#383838] border border-[#333333] text-xs font-medium text-[#FFFFFF] transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${checking ? "animate-spin" : ""}`}
            />
            <span>{checking ? "Checking..." : "Refresh Status"}</span>
          </button>
        </div>

        {/* 1. General Settings */}
        <section className="rounded-lg bg-[#111111] border border-[#262626] p-5">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#262626]">
            <div>
              <h2 className="text-sm font-semibold text-[#FFFFFF]">
                General Settings
              </h2>
              <p className="mt-0.5 text-xs text-[#707070]">
                Client-side preferences saved locally in this browser. Theme
                remains locked to OBSYRA&apos;s pure black and grey palette.
              </p>
            </div>
            <button
              type="button"
              onClick={onResetPreferences}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#181818] hover:bg-[#252525] border border-[#333333] text-xs text-[#A0A0A0] hover:text-[#FFFFFF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Preferences</span>
            </button>
          </div>

          <div className="divide-y divide-[#262626]">
            <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <label
                  htmlFor="default-view-select"
                  className="text-xs font-medium text-[#FFFFFF]"
                >
                  Default Landing View
                </label>
                <p className="mt-0.5 text-xs text-[#707070]">
                  Choose which workspace opens automatically when OBSYRA loads.
                </p>
              </div>
              <select
                id="default-view-select"
                value={preferences.defaultView}
                onChange={(e) =>
                  onUpdatePreferences({
                    ...preferences,
                    defaultView: e.target.value as SettingsTargetView,
                  })
                }
                className="h-9 px-3 rounded-md bg-[#080808] border border-[#333333] text-xs text-[#FFFFFF] focus:outline-none focus:border-[#707070] cursor-pointer"
              >
                <option value="dashboard">Dashboard</option>
                <option value="console">Agent Console</option>
                <option value="analytics">Analytics</option>
                <option value="traces">Trace Explorer</option>
                <option value="blueprint">Python Blueprint</option>
                <option value="settings">Settings</option>
              </select>
            </div>

            <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-[#FFFFFF]">
                  Reduced Motion
                </div>
                <p className="mt-0.5 text-xs text-[#707070]">
                  Minimize transitions and spinner animations across the dashboard.
                </p>
              </div>
              <div className="flex items-center gap-1 p-0.5 bg-[#080808] border border-[#262626] rounded-md self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() =>
                    onUpdatePreferences({ ...preferences, reducedMotion: false })
                  }
                  className={`px-3 py-1.5 text-xs rounded transition-colors whitespace-nowrap cursor-pointer ${
                    !preferences.reducedMotion
                      ? "bg-[#252525] text-[#FFFFFF] font-medium"
                      : "text-[#707070] hover:text-[#FFFFFF]"
                  }`}
                >
                  Standard
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdatePreferences({ ...preferences, reducedMotion: true })
                  }
                  className={`px-3 py-1.5 text-xs rounded transition-colors whitespace-nowrap cursor-pointer ${
                    preferences.reducedMotion
                      ? "bg-[#252525] text-[#FFFFFF] font-medium"
                      : "text-[#707070] hover:text-[#FFFFFF]"
                  }`}
                >
                  Reduced
                </button>
              </div>
            </div>

            <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-[#FFFFFF]">
                  Visual Theme
                </div>
                <p className="mt-0.5 text-xs text-[#707070]">
                  Pure Black &amp; Grey Monochrome (`#000000` / `#111111` /
                  `#FFFFFF`). Alternate themes are not enabled.
                </p>
              </div>
              <span className="font-mono text-xs text-[#A0A0A0] whitespace-nowrap">
                Monochrome (Fixed)
              </span>
            </div>
          </div>
        </section>

        {/* 2. AI Model Configuration & 3. API Configuration Status */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="rounded-lg bg-[#111111] border border-[#262626] p-5">
            <h2 className="text-sm font-semibold text-[#FFFFFF]">
              AI Model Configuration
            </h2>
            <p className="mt-0.5 text-xs text-[#707070] pb-4 border-b border-[#262626]">
              Read-only runtime configuration reported by the server. Model
              selection is controlled in server code (`server/geminiClient.ts`).
            </p>

            <dl className="divide-y divide-[#262626] text-xs">
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-[#707070]">Active Model</dt>
                <dd className="font-mono text-[#FFFFFF]">{activeModel}</dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-[#707070]">SDK / Interface</dt>
                <dd className="font-mono text-[#A0A0A0]">
                  @google/genai · Interactions API
                </dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-[#707070]">Registered Tools</dt>
                <dd className="font-mono tabular-nums text-[#FFFFFF]">
                  {REGISTERED_TOOLS.length}
                </dd>
              </div>
            </dl>

            <div className="mt-3 pt-3 border-t border-[#262626] space-y-1.5">
              {REGISTERED_TOOLS.map((tool) => (
                <div
                  key={tool.name}
                  className="flex items-center justify-between gap-3 text-xs"
                >
                  <span className="font-mono text-[#A0A0A0]">{tool.name}</span>
                  <span className="text-[#707070] truncate text-right">
                    {tool.detail}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-lg bg-[#111111] border border-[#262626] p-5 flex flex-col justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#FFFFFF]">
                API Configuration Status
              </h2>
              <p className="mt-0.5 text-xs text-[#707070] pb-4 border-b border-[#262626]">
                Boolean presence checks only. Secret values are never sent to the
                browser or rendered in this interface.
              </p>

              <dl className="divide-y divide-[#262626] text-xs">
                <div className="py-3.5 flex items-center justify-between gap-4">
                  <div>
                    <dt className="font-mono text-[#FFFFFF]">GEMINI_API_KEY</dt>
                    <dd className="text-[#707070] mt-0.5">
                      Required for Gemini agent reasoning and summarization
                    </dd>
                  </div>
                  <span
                    className={`font-mono whitespace-nowrap shrink-0 ${
                      geminiConfigured
                        ? "text-[#FFFFFF] font-medium"
                        : "text-[#A0A0A0] underline underline-offset-4 decoration-[#707070]"
                    }`}
                  >
                    {checking && !health
                      ? "Checking"
                      : geminiConfigured
                      ? "Configured"
                      : "Not Configured"}
                  </span>
                </div>

                <div className="py-3.5 flex items-center justify-between gap-4">
                  <div>
                    <dt className="font-mono text-[#FFFFFF]">SENTRY_DSN</dt>
                    <dd className="text-[#707070] mt-0.5">
                      Optional for outbound Sentry Cloud tracing and issues
                    </dd>
                  </div>
                  <span
                    className={`font-mono whitespace-nowrap shrink-0 ${
                      sentryConfigured
                        ? "text-[#FFFFFF] font-medium"
                        : "text-[#A0A0A0]"
                    }`}
                  >
                    {checking && !health
                      ? "Checking"
                      : sentryConfigured
                      ? "Configured"
                      : "Not Configured"}
                  </span>
                </div>

                <div className="py-3.5 flex items-center justify-between gap-4">
                  <div>
                    <dt className="font-mono text-[#FFFFFF]">
                      SENTRY_ENVIRONMENT
                    </dt>
                    <dd className="text-[#707070] mt-0.5">
                      Environment tag attached to outbound Sentry events
                    </dd>
                  </div>
                  <span className="font-mono text-[#A0A0A0] whitespace-nowrap shrink-0">
                    {sentryEnvironment}
                  </span>
                </div>
              </dl>
            </div>

            <p className="mt-4 pt-3 border-t border-[#262626] text-xs text-[#707070] leading-relaxed">
              To add or rotate credentials, update them externally in AI
              Studio&apos;s <span className="text-[#A0A0A0]">Settings → Secrets</span>{" "}
              panel and restart the server.
            </p>
          </section>
        </div>

        {/* 4. Sentry Configuration & 5. System Health */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="rounded-lg bg-[#111111] border border-[#262626] p-5">
            <h2 className="text-sm font-semibold text-[#FFFFFF]">
              Sentry Configuration
            </h2>
            <p className="mt-0.5 text-xs text-[#707070] pb-4 border-b border-[#262626]">
              Live observability configuration reported by the server.
            </p>

            <dl className="divide-y divide-[#262626] text-xs">
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-[#707070]">SDK Package</dt>
                <dd className="font-mono text-[#FFFFFF]">{sentrySdk}</dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-[#707070]">Environment</dt>
                <dd className="font-mono text-[#FFFFFF]">{sentryEnvironment}</dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-[#707070]">Delivery Mode</dt>
                <dd className="font-mono text-[#A0A0A0] text-right">
                  {sentryConfigured
                    ? "Cloud DSN (outbound)"
                    : "Local Trace Recorder"}
                </dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-[#707070]">Traces Forwarded (Session)</dt>
                <dd className="font-mono tabular-nums text-[#FFFFFF]">
                  {forwardedCount.toLocaleString()}
                </dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-[#707070]">Cloud Read-Back</dt>
                <dd className="font-mono text-[#707070] text-right">
                  Not implemented
                </dd>
              </div>
            </dl>
          </section>

          <section className="rounded-lg bg-[#111111] border border-[#262626] p-5">
            <h2 className="text-sm font-semibold text-[#FFFFFF]">
              System Health
            </h2>
            <p className="mt-0.5 text-xs text-[#707070] pb-4 border-b border-[#262626]">
              Live check against <span className="font-mono">/api/health</span>{" "}
              and session telemetry store.
            </p>

            {healthError && (
              <div className="mt-3 mb-2 flex items-start gap-2 rounded-md bg-[#181818] border border-[#333333] p-3 text-xs text-[#FFFFFF]">
                <AlertCircle className="w-4 h-4 text-[#FFFFFF] shrink-0 mt-0.5" />
                <span>{healthError}</span>
              </div>
            )}

            <dl className="divide-y divide-[#262626] text-xs">
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-[#707070]">Backend API Status</dt>
                <dd className="font-mono text-[#FFFFFF]">
                  {checking && !health
                    ? "Checking..."
                    : healthError
                    ? "Unreachable"
                    : health?.status === "ok"
                    ? "OK"
                    : health?.status ?? "Unknown"}
                </dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-[#707070]">Health Check Latency</dt>
                <dd className="font-mono tabular-nums text-[#FFFFFF]">
                  {healthLatencyMs !== null ? `${healthLatencyMs} ms` : "—"}
                </dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-[#707070]">Recorded Executions</dt>
                <dd className="font-mono tabular-nums text-[#FFFFFF]">
                  {(analytics?.totalExecutions ?? 0).toLocaleString()}
                </dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-[#707070]">Execution History Storage</dt>
                <dd className="font-mono text-[#A0A0A0] text-right">
                  {(() => {
                    const storage = health?.storage ?? analytics?.storageStatus;
                    if (!storage) return "Checking...";
                    return storage.persistent
                      ? `SQLite (persistent · v${storage.schemaVersion})`
                      : "Memory fallback (non-persistent)";
                  })()}
                </dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-[#707070]">Last Checked</dt>
                <dd className="font-mono tabular-nums text-[#A0A0A0]">
                  {lastCheckedAt ?? "—"}
                </dd>
              </div>
            </dl>
          </section>
        </div>

        {/* 6. About OBSYRA */}
        <section className="rounded-lg bg-[#111111] border border-[#262626] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[#FFFFFF]">
              About OBSYRA
            </h2>
            <p className="mt-1 text-xs text-[#A0A0A0]">
              See Beyond Execution. · Transparent AI agent execution with
              multi-tool calling, live span tracing, and honest telemetry.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono text-[#707070]">
              <span>React + Vite</span>
              <span aria-hidden="true">·</span>
              <span>Express + TypeScript</span>
              <span aria-hidden="true">·</span>
              <span>Google Gemini</span>
              <span aria-hidden="true">·</span>
              <span>@sentry/node</span>
              <span aria-hidden="true">·</span>
              <span>Python + Streamlit blueprint</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate("blueprint")}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-[#252525] hover:bg-[#383838] border border-[#333333] text-xs font-medium text-[#FFFFFF] transition-colors whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>Open Python Blueprint</span>
          </button>
        </section>
      </div>
    </div>
  );
};

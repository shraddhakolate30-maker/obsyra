import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  LayoutDashboard,
  Terminal,
  BarChart3,
  GitBranch,
  Code2,
  Settings,
  RotateCcw,
  Trash2,
  Download,
  Menu,
  X,
} from "lucide-react";
import type {
  AgentStreamEvent,
  AnalyticsSummary,
  ChatMessage,
  ExecutionRecord,
  TraceSpan,
} from "./types/obsyra";
import { ObsyraLogo } from "./components/ObsyraLogo";
import { DashboardView } from "./components/DashboardView";
import { AgentConsoleView } from "./components/AgentConsoleView";
import { AnalyticsView } from "./components/AnalyticsView";
import { TraceExplorerView } from "./components/TraceExplorerView";
import { PythonBlueprintView } from "./components/PythonBlueprintView";
import {
  DEFAULT_PREFERENCES,
  SettingsView,
  type ObsyraPreferences,
} from "./components/SettingsView";

type WorkspaceView =
  | "dashboard"
  | "console"
  | "analytics"
  | "traces"
  | "blueprint"
  | "settings";

const VIEW_LABELS: Record<WorkspaceView, string> = {
  dashboard: "Dashboard",
  console: "Agent Console",
  analytics: "Analytics",
  traces: "Trace Explorer",
  blueprint: "Python Blueprint",
  settings: "Settings",
};

const PREFS_STORAGE_KEY = "obsyra_preferences_v1";
const VALID_VIEWS: ReadonlyArray<WorkspaceView> = [
  "dashboard",
  "console",
  "analytics",
  "traces",
  "blueprint",
  "settings",
];

function loadPreferences(): ObsyraPreferences {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<ObsyraPreferences>;
    const defaultView =
      parsed.defaultView && VALID_VIEWS.includes(parsed.defaultView)
        ? parsed.defaultView
        : DEFAULT_PREFERENCES.defaultView;
    return {
      defaultView,
      reducedMotion: Boolean(parsed.reducedMotion),
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

function createSessionId(): string {
  return `sess_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

export function App() {
  const [preferences, setPreferences] = useState<ObsyraPreferences>(() =>
    loadPreferences()
  );
  const [activeView, setActiveView] = useState<WorkspaceView>(
    () => preferences.defaultView
  );
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [sessionId, setSessionId] = useState<string>(() => createSessionId());
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [executions, setExecutions] = useState<ExecutionRecord[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);

  const [selectedExecutionId, setSelectedExecutionId] = useState<string | null>(null);
  const [telemetryLoading, setTelemetryLoading] = useState(true);
  const [telemetryError, setTelemetryError] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [liveStage, setLiveStage] = useState<string | null>(null);
  const [liveDetail, setLiveDetail] = useState<string | null>(null);
  const [liveSpans, setLiveSpans] = useState<TraceSpan[]>([]);

  const abortRef = useRef<AbortController | null>(null);

  const refreshTelemetry = useCallback(async () => {
    setTelemetryError(null);
    try {
      const [analyticsRes, execsRes] = await Promise.all([
        fetch("/api/analytics", { cache: "no-store" }),
        fetch("/api/executions", { cache: "no-store" }),
      ]);
      if (!analyticsRes.ok || !execsRes.ok) {
        throw new Error(
          `Failed to load execution history (HTTP ${
            !analyticsRes.ok ? analyticsRes.status : execsRes.status
          }).`
        );
      }
      setAnalytics(await analyticsRes.json());
      const payload = await execsRes.json();
      setExecutions(payload.executions ?? []);
    } catch (err) {
      setTelemetryError(
        err instanceof Error
          ? err.message
          : "Unable to load persisted execution history."
      );
    } finally {
      setTelemetryLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshTelemetry();
  }, [refreshTelemetry]);

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(preferences));
    } catch {
      // Ignore storage quota errors in restricted iframe contexts
    }
    if (preferences.reducedMotion) {
      document.documentElement.dataset.motion = "reduced";
    } else {
      delete document.documentElement.dataset.motion;
    }
  }, [preferences]);

  const handleSendPrompt = async (prompt: string) => {
    if (isRunning) return;

    const userMsg: ChatMessage = {
      id: `user_${Date.now()}`,
      role: "user",
      content: prompt,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setIsRunning(true);
    setLiveStage("Connecting to OBSYRA agent...");
    setLiveDetail(null);
    setLiveSpans([]);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch("/api/agent/run-stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, sessionId }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        const errBody = await response.json().catch(() => ({}));
        throw new Error(errBody.error || `Request failed (${response.status})`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let completedRecord: ExecutionRecord | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const chunks = buffer.split("\n\n");
        buffer = chunks.pop() ?? "";

        for (const chunk of chunks) {
          const line = chunk
            .split("\n")
            .find((l) => l.startsWith("data: "));
          if (!line) continue;
          const rawJson = line.slice(6).trim();
          if (!rawJson) continue;

          let evt: AgentStreamEvent;
          try {
            evt = JSON.parse(rawJson);
          } catch {
            continue;
          }

          if (
            evt.type === "execution.started" ||
            evt.type === "status.update" ||
            evt.type === "tool.started"
          ) {
            if (evt.stage) setLiveStage(evt.stage);
            if (evt.detail) setLiveDetail(evt.detail);
          } else if (evt.type === "span.started" && evt.span) {
            const incoming = evt.span;
            setLiveSpans((prev) => [...prev, incoming]);
          } else if (evt.type === "span.completed" && evt.span) {
            const updated = evt.span;
            setLiveSpans((prev) =>
              prev.map((sp) => (sp.spanId === updated.spanId ? updated : sp))
            );
          } else if (
            (evt.type === "execution.completed" || evt.type === "execution.error") &&
            evt.execution
          ) {
            completedRecord = evt.execution;
          }
        }
      }

      if (completedRecord) {
        const assistantMsg: ChatMessage = {
          id: `asst_${completedRecord.id}`,
          role: "assistant",
          content: completedRecord.response,
          timestamp: completedRecord.endedAt,
          executionId: completedRecord.id,
          status: completedRecord.status,
          toolCalls: completedRecord.toolCalls,
          citations: completedRecord.citations,
          tokens: completedRecord.tokens,
          durationMs: completedRecord.durationMs,
          error: completedRecord.error
            ? `${completedRecord.error.type}: ${completedRecord.error.message}`
            : undefined,
        };
        setMessages((prev) => [...prev, assistantMsg]);
        setSelectedExecutionId(completedRecord.id);
      }
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : "Execution failed.";
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: "assistant",
          content: "",
          timestamp: new Date().toISOString(),
          status: "error",
          error: errorMsg,
        },
      ]);
    } finally {
      setIsRunning(false);
      setLiveStage(null);
      setLiveDetail(null);
      abortRef.current = null;
      await refreshTelemetry();
    }
  };

  const handleNewSession = async () => {
    if (isRunning) return;
    try {
      await fetch("/api/agent/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId }),
      });
    } catch {
      // Ignore network error on reset
    }
    setMessages([]);
    setLiveSpans([]);
    setSessionId(createSessionId());
  };

  const handleClearAnalytics = async () => {
    await fetch("/api/executions", { method: "DELETE" });
    setSelectedExecutionId(null);
    await refreshTelemetry();
  };

  const handleExportAnalytics = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      summary: analytics,
      executions,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `obsyra-analytics-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleInspectTrace = (executionId: string) => {
    setSelectedExecutionId(executionId);
    setActiveView("traces");
  };

  const activeExecution =
    executions.find((e) => e.id === selectedExecutionId) ?? executions[0] ?? null;

  const navItems: Array<{
    id: WorkspaceView;
    label: string;
    icon: React.FC<{ className?: string }>;
    count?: number;
  }> = [
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { id: "console", label: "Agent Console", icon: Terminal },
    {
      id: "analytics",
      label: "Analytics",
      icon: BarChart3,
      count: analytics?.totalExecutions,
    },
    {
      id: "traces",
      label: "Trace Explorer",
      icon: GitBranch,
      count: executions.length,
    },
    { id: "blueprint", label: "Python Blueprint", icon: Code2 },
    { id: "settings", label: "Settings", icon: Settings },
  ];

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      <div className="px-5 py-5 border-b border-[#262626]">
        <ObsyraLogo showTagline />
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1" aria-label="OBSYRA workspace">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveView(item.id);
                setMobileNavOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-md text-sm transition-colors cursor-pointer whitespace-nowrap border ${
                active
                  ? "bg-[#181818] border-[#333333] text-[#FFFFFF] font-medium"
                  : "border-transparent text-[#A0A0A0] hover:text-[#FFFFFF] hover:bg-[#111111]"
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? "text-[#FFFFFF]" : "text-[#707070]"
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.count === "number" && item.count > 0 && (
                <span className="font-mono text-xs tabular-nums text-[#707070]">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Quiet Runtime Metadata Footer inside Sidebar */}
      <div className="px-5 py-4 border-t border-[#262626] space-y-2 text-xs text-[#A0A0A0]">
        <div className="flex items-center justify-between">
          <span className="text-[#707070]">Model</span>
          <span className="font-mono text-[#FFFFFF]">
            {analytics?.geminiStatus.activeModel ?? "gemini-helium"}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[#707070]">Sentry</span>
          <span className="font-mono text-[#A0A0A0]">
            {analytics?.sentryStatus.dsnConfigured ? "Cloud DSN" : "Local Trace"}
          </span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-[#000000] text-[#FFFFFF]">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-[252px] shrink-0 flex-col bg-[#080808] border-r border-[#262626]">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 md:hidden flex">
          <div className="w-[260px] bg-[#080808] border-r border-[#333333] h-full relative z-10">
            {renderSidebarContent()}
          </div>
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileNavOpen(false)}
            className="flex-1 bg-black/80"
          />
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0 bg-[#000000]">
        {/* Contextual Top Bar */}
        <header className="h-14 shrink-0 px-5 border-b border-[#262626] bg-[#080808] flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Toggle navigation"
              onClick={() => setMobileNavOpen((o) => !o)}
              className="md:hidden p-1.5 rounded-md text-[#A0A0A0] hover:text-[#FFFFFF] hover:bg-[#181818]"
            >
              {mobileNavOpen ? (
                <X className="w-5 h-5" />
              ) : (
                <Menu className="w-5 h-5" />
              )}
            </button>
            <div className="flex items-center gap-2 text-sm whitespace-nowrap truncate">
              <span className="text-[#707070]">OBSYRA</span>
              <span className="text-[#333333]" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-[#FFFFFF]">
                {VIEW_LABELS[activeView]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {activeView === "console" && (
              <button
                type="button"
                onClick={handleNewSession}
                disabled={isRunning}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#252525] hover:bg-[#383838] border border-[#333333] text-xs font-medium text-[#FFFFFF] transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>New Session</span>
              </button>
            )}

            {(activeView === "analytics" || activeView === "traces") &&
              executions.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={handleClearAnalytics}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#181818] hover:bg-[#252525] border border-[#333333] text-xs text-[#A0A0A0] hover:text-[#FFFFFF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear History</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportAnalytics}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#252525] hover:bg-[#383838] border border-[#333333] text-xs font-medium text-[#FFFFFF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export JSON</span>
                  </button>
                </>
              )}

            {(activeView === "blueprint" || activeView === "settings") && (
              <button
                type="button"
                onClick={() => setActiveView("console")}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#252525] hover:bg-[#383838] border border-[#333333] text-xs font-medium text-[#FFFFFF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Open Agent Console</span>
              </button>
            )}
          </div>
        </header>

        {/* Active Workspace Viewport */}
        <main className="flex-1 min-h-0 overflow-hidden bg-[#000000]">
          {activeView === "dashboard" && (
            <DashboardView
              analytics={analytics}
              executions={executions}
              onRefreshTelemetry={refreshTelemetry}
              onNavigate={(view) => setActiveView(view)}
              onInspectTrace={handleInspectTrace}
            />
          )}

          {activeView === "console" && (
            <AgentConsoleView
              messages={messages}
              activeExecution={activeExecution}
              liveSpans={liveSpans}
              liveStage={liveStage}
              liveDetail={liveDetail}
              isRunning={isRunning}
              geminiConfigured={analytics?.geminiStatus.apiKeyConfigured ?? true}
              activeModel={analytics?.geminiStatus.activeModel ?? "gemini-helium"}
              sentryDsnConfigured={analytics?.sentryStatus.dsnConfigured ?? false}
              onSendPrompt={handleSendPrompt}
              onSelectExecution={(id) => setSelectedExecutionId(id)}
              onInspectTrace={handleInspectTrace}
            />
          )}

          {activeView === "analytics" && (
            <AnalyticsView
              summary={analytics}
              executions={executions}
              loading={telemetryLoading}
              error={telemetryError}
              onRetry={refreshTelemetry}
              onInspectTrace={handleInspectTrace}
              onGoToConsole={() => setActiveView("console")}
            />
          )}

          {activeView === "traces" && (
            <TraceExplorerView
              executions={executions}
              selectedExecutionId={selectedExecutionId}
              sentryStatus={analytics?.sentryStatus ?? null}
              loading={telemetryLoading}
              error={telemetryError}
              onRetry={refreshTelemetry}
              onSelectExecution={(id) => setSelectedExecutionId(id)}
              onGoToConsole={() => setActiveView("console")}
            />
          )}

          {activeView === "blueprint" && <PythonBlueprintView />}

          {activeView === "settings" && (
            <SettingsView
              analytics={analytics}
              preferences={preferences}
              onUpdatePreferences={setPreferences}
              onResetPreferences={() => setPreferences(DEFAULT_PREFERENCES)}
              onRefreshTelemetry={refreshTelemetry}
              onNavigate={(view) => setActiveView(view)}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default App;

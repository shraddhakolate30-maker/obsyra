import React, { useEffect, useState } from "react";
import { Check, Copy, Download, FileCode2, FolderTree, Terminal } from "lucide-react";
import type { BlueprintFile, BlueprintGuideStep } from "../types/obsyra";

interface BlueprintData {
  projectName: string;
  tagline: string;
  rootFolder: string;
  steps: BlueprintGuideStep[];
  files: BlueprintFile[];
}

export const PythonBlueprintView: React.FC = () => {
  const [data, setData] = useState<BlueprintData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"guide" | "code">("guide");
  const [selectedPath, setSelectedPath] = useState<string>("README.md");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    fetch("/api/blueprint")
      .then((res) => {
        if (!res.ok) throw new Error("Failed to load Python project blueprint.");
        return res.json();
      })
      .then((payload: BlueprintData) => {
        if (!mounted) return;
        setData(payload);
        if (payload.files.length > 0) {
          setSelectedPath(payload.files[0].path);
        }
      })
      .catch((err) => {
        if (!mounted) return;
        setError(err instanceof Error ? err.message : "Failed to load blueprint.");
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1600);
    } catch {
      // Clipboard API unavailable in restricted iframe
    }
  };

  const downloadFile = (file: BlueprintFile) => {
    const blob = new Blob([file.content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.path.split("/").pop() || file.path;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="h-full p-6 bg-[#000000]">
        <div className="max-w-5xl mx-auto space-y-4">
          <div className="h-7 w-64 rounded bg-[#181818] animate-pulse" />
          <div className="h-36 w-full rounded-lg bg-[#111111] animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 text-sm text-[#FFFFFF] bg-[#000000]">
        {error || "Unable to load Python Blueprint."}
      </div>
    );
  }

  const selectedFile =
    data.files.find((f) => f.path === selectedPath) ?? data.files[0];

  return (
    <div className="h-full flex flex-col overflow-hidden bg-[#000000]">
      {/* Sub-navigation bar */}
      <div className="px-6 py-3.5 border-b border-[#262626] bg-[#080808] flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-base font-semibold text-[#FFFFFF]">
            Python + Streamlit + Sentry Architecture
          </h1>
          <p className="text-xs text-[#A0A0A0] mt-0.5">
            {data.files.length} syntax-verified modules · Unit-tested tools ·
            Step-by-step beginner build guide
          </p>
        </div>

        <div className="flex items-center gap-1 p-0.5 bg-[#000000] border border-[#262626] rounded-md">
          <button
            type="button"
            onClick={() => setActiveTab("guide")}
            className={`px-3 py-1.5 text-xs rounded transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === "guide"
                ? "bg-[#252525] text-[#FFFFFF] font-medium"
                : "text-[#707070] hover:text-[#FFFFFF]"
            }`}
          >
            Step-by-Step Guide
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("code")}
            className={`px-3 py-1.5 text-xs rounded transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === "code"
                ? "bg-[#252525] text-[#FFFFFF] font-medium"
                : "text-[#707070] hover:text-[#FFFFFF]"
            }`}
          >
            Source Files ({data.files.length})
          </button>
        </div>
      </div>

      {activeTab === "guide" ? (
        <div className="flex-1 overflow-y-auto px-6 py-6 bg-[#000000]">
          <div className="max-w-5xl mx-auto space-y-6">
            {/* Folder Architecture Overview */}
            <section className="rounded-lg bg-[#111111] border border-[#262626] p-5">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#FFFFFF] mb-3">
                <FolderTree className="w-4 h-4 text-[#A0A0A0]" />
                <span>Complete Modular Project Structure</span>
              </div>
              <pre className="p-4 rounded-md bg-[#080808] border border-[#262626] text-xs font-mono text-[#A0A0A0] overflow-x-auto leading-relaxed">
{`obsyra/
├── app.py                        # Streamlit UI entrypoint (Chat, Analytics, Traces)
├── requirements.txt              # Official google-genai, streamlit, sentry-sdk
├── .env.example                  # Environment variable template (never commit .env)
├── README.md                     # Setup, API keys, and GitHub checklist
├── config/
│   └── settings.py               # Loads GEMINI_API_KEY and SENTRY_DSN from env
├── observability/
│   └── sentry_setup.py           # Sentry Agent Tracing spans & exception capture
├── tools/
│   ├── calculator.py             # AST-safe math evaluator (zero eval())
│   ├── datetime_tool.py          # Timezone-aware date/time & offset math
│   ├── summarizer.py             # Text summarization with compression stats
│   ├── research_tool.py          # Google Search grounded research + citations
│   └── registry.py               # Gemini FunctionDeclaration schemas & dispatcher
├── agent/
│   └── obsyra_agent.py           # Multi-turn loop, error recovery, token tracking
├── analytics/
│   └── metrics_store.py          # Real JSONL execution log & honest metrics
├── ui/
│   └── styles.py                 # Black and grey monochrome Streamlit theme CSS
└── tests/
    └── test_tools.py             # Verified unit tests for tools & analytics`}
              </pre>
            </section>

            {/* 6-Step Beginner Roadmap */}
            <div className="space-y-4">
              {data.steps.map((step) => {
                const cmdBlock = step.commands.join("\n");
                return (
                  <section
                    key={step.stepNumber}
                    className="rounded-lg bg-[#111111] border border-[#262626] p-5"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h2 className="text-sm font-semibold text-[#FFFFFF]">
                        0{step.stepNumber}. {step.title}
                      </h2>
                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                        {step.files.map((filePath) => (
                          <button
                            key={filePath}
                            type="button"
                            onClick={() => {
                              setSelectedPath(filePath);
                              setActiveTab("code");
                            }}
                            className="text-[#A0A0A0] hover:text-[#FFFFFF] underline underline-offset-2 decoration-[#333333] cursor-pointer"
                          >
                            {filePath}
                          </button>
                        ))}
                      </div>
                    </div>

                    <p className="mt-2 text-xs text-[#A0A0A0] leading-relaxed">
                      {step.summary}
                    </p>

                    <div className="mt-4 rounded-md bg-[#080808] border border-[#262626] overflow-hidden">
                      <div className="px-3.5 py-2 border-b border-[#262626] flex items-center justify-between text-[11px] font-mono text-[#707070]">
                        <span className="inline-flex items-center gap-1.5">
                          <Terminal className="w-3.5 h-3.5 text-[#707070]" />
                          Terminal Commands
                        </span>
                        <button
                          type="button"
                          onClick={() => copyText(`step-${step.stepNumber}`, cmdBlock)}
                          className="inline-flex items-center gap-1 text-[#A0A0A0] hover:text-[#FFFFFF] cursor-pointer"
                        >
                          {copiedKey === `step-${step.stepNumber}` ? (
                            <>
                              <Check className="w-3 h-3 text-[#FFFFFF]" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                      <pre className="p-3.5 text-xs font-mono text-[#FFFFFF] overflow-x-auto leading-relaxed">
                        {cmdBlock}
                      </pre>
                    </div>

                    <p className="mt-3 text-xs text-[#A0A0A0]">
                      <span className="text-[#FFFFFF] font-medium">
                        Verify before moving on:
                      </span>{" "}
                      {step.verification}
                    </p>
                  </section>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-[290px_minmax(0,1fr)] min-h-0 overflow-hidden">
          {/* File Explorer Sidebar */}
          <div className="border-r border-[#262626] overflow-y-auto divide-y divide-[#262626] bg-[#080808]">
            {data.files.map((file) => {
              const active = selectedFile?.path === file.path;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSelectedPath(file.path)}
                  className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                    active
                      ? "bg-[#181818] text-[#FFFFFF]"
                      : "hover:bg-[#111111] text-[#A0A0A0]"
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-mono">
                    <FileCode2
                      className={`w-3.5 h-3.5 shrink-0 ${
                        active ? "text-[#FFFFFF]" : "text-[#707070]"
                      }`}
                    />
                    <span className="truncate">{file.path}</span>
                  </div>
                  <div className="mt-1 pl-5.5 text-[11px] text-[#707070] truncate">
                    Step {file.stepNumber} · {file.title}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Code Viewer */}
          {selectedFile && (
            <div className="flex flex-col min-h-0 overflow-hidden bg-[#000000]">
              <div className="px-6 py-4 border-b border-[#262626] bg-[#111111] flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-xs font-mono text-[#707070]">
                    {selectedFile.directory}
                    <span className="text-[#FFFFFF]">
                      {selectedFile.path.split("/").pop()}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#A0A0A0]">
                    {selectedFile.purpose}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      copyText(`file-${selectedFile.path}`, selectedFile.content)
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#181818] hover:bg-[#252525] border border-[#333333] text-xs text-[#A0A0A0] hover:text-[#FFFFFF] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {copiedKey === `file-${selectedFile.path}` ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#FFFFFF]" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy File</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadFile(selectedFile)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#252525] hover:bg-[#383838] border border-[#333333] text-xs font-medium text-[#FFFFFF] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-auto p-6 bg-[#000000]">
                <pre className="text-xs font-mono text-[#E5E5E5] leading-relaxed whitespace-pre">
                  {selectedFile.content}
                </pre>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

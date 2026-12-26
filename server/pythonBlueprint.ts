import fs from "fs";
import path from "path";
import type { BlueprintFile, BlueprintGuideStep } from "../src/types/obsyra.js";

const PYTHON_ROOT = path.resolve(process.cwd(), "python_obsyra");

interface BlueprintManifestEntry {
  relPath: string;
  title: string;
  purpose: string;
  language: string;
  stepNumber: number;
}

const BLUEPRINT_MANIFEST: BlueprintManifestEntry[] = [
  {
    relPath: "README.md",
    title: "Project Guide & Architecture",
    purpose: "Complete step-by-step setup instructions, API key configuration, GitHub workflow, and testing checklist.",
    language: "markdown",
    stepNumber: 1,
  },
  {
    relPath: "requirements.txt",
    title: "Python Dependencies",
    purpose: "Pinned official Google GenAI SDK, Streamlit, Sentry SDK, python-dotenv, and pytest packages.",
    language: "text",
    stepNumber: 1,
  },
  {
    relPath: ".env.example",
    title: "Environment Template",
    purpose: "Safe environment variable template for GEMINI_API_KEY and SENTRY_DSN (never commit .env).",
    language: "bash",
    stepNumber: 1,
  },
  {
    relPath: "config/settings.py",
    title: "Configuration Loader",
    purpose: "Loads environment variables via python-dotenv and validates configuration safely without exposing secrets.",
    language: "python",
    stepNumber: 2,
  },
  {
    relPath: "observability/sentry_setup.py",
    title: "Sentry Agent Tracing",
    purpose: "Initializes Sentry SDK with OpenTelemetry GenAI spans (gen_ai.invoke_agent, gen_ai.chat, gen_ai.execute_tool) and local trace recording.",
    language: "python",
    stepNumber: 2,
  },
  {
    relPath: "tools/calculator.py",
    title: "Calculator Tool (AST-Safe)",
    purpose: "Evaluates math expressions safely using Python's ast module (zero eval()) with explicit division-by-zero handling.",
    language: "python",
    stepNumber: 3,
  },
  {
    relPath: "tools/datetime_tool.py",
    title: "Date & Time Tool",
    purpose: "Timezone-aware date/time lookups and day-offset math using Python's standard zoneinfo module.",
    language: "python",
    stepNumber: 3,
  },
  {
    relPath: "tools/summarizer.py",
    title: "Text Summarization Tool",
    purpose: "Summarizes passages via Gemini with real word/sentence counts, reading time, and compression metrics.",
    language: "python",
    stepNumber: 3,
  },
  {
    relPath: "tools/research_tool.py",
    title: "Basic Research Tool",
    purpose: "Runs Google Search-grounded Gemini research calls and extracts real citation URLs and titles.",
    language: "python",
    stepNumber: 3,
  },
  {
    relPath: "tools/registry.py",
    title: "Tool Registry & Dispatcher",
    purpose: "Registers all four tools for Gemini function calling and wraps execution with Sentry tool spans.",
    language: "python",
    stepNumber: 3,
  },
  {
    relPath: "analytics/metrics_store.py",
    title: "Analytics & History Store",
    purpose: "Tracks real execution counts, latency averages, API-reported vs estimated tokens, and JSONL history.",
    language: "python",
    stepNumber: 4,
  },
  {
    relPath: "agent/obsyra_agent.py",
    title: "OBSYRA Gemini Agent Core",
    purpose: "Orchestrates conversation context, Gemini function calling loops, tool error recovery, and Sentry traces.",
    language: "python",
    stepNumber: 4,
  },
  {
    relPath: "ui/styles.py",
    title: "Dark Navy & Violet Theme CSS",
    purpose: "Custom Streamlit styling establishing OBSYRA's deep navy, slate, and violet SaaS visual identity.",
    language: "python",
    stepNumber: 5,
  },
  {
    relPath: "app.py",
    title: "Streamlit Application Entrypoint",
    purpose: "Interactive chat workspace, live tool execution inspector, Sentry trace waterfall, and analytics dashboard.",
    language: "python",
    stepNumber: 5,
  },
  {
    relPath: "tests/test_tools.py",
    title: "Unit Tests (Tools & Analytics)",
    purpose: "Automated verification suite testing AST calculator safety, timezone math, error handling, and real metrics aggregation.",
    language: "python",
    stepNumber: 6,
  },
];

export const BLUEPRINT_GUIDE_STEPS: BlueprintGuideStep[] = [
  {
    stepNumber: 1,
    title: "Initialize Project, Virtual Environment & API Keys",
    summary:
      "Create your isolated Python 3.11+ environment, install official packages from requirements.txt, and obtain your Google AI Studio Gemini key and optional Sentry DSN.",
    files: ["README.md", "requirements.txt", ".env.example"],
    commands: [
      "mkdir obsyra && cd obsyra",
      "python3 -m venv .venv",
      "source .venv/bin/activate   # Windows PowerShell: .venv\\Scripts\\Activate.ps1",
      "pip install -r requirements.txt",
      "cp .env.example .env",
    ],
    verification: "Run `python3 -c \"import google.genai, streamlit, sentry_sdk; print('OK')\"` to verify all SDKs load cleanly.",
  },
  {
    stepNumber: 2,
    title: "Configure Settings & Sentry Agent Tracing",
    summary:
      "Load keys strictly from environment variables via config/settings.py and wire up Sentry Agent Tracing spans (gen_ai.invoke_agent, gen_ai.chat, gen_ai.execute_tool) in observability/sentry_setup.py.",
    files: ["config/settings.py", "observability/sentry_setup.py"],
    commands: [
      "python3 -m py_compile config/settings.py observability/sentry_setup.py",
      "python3 -c \"from config.settings import load_settings; s = load_settings(); print('Model:', s.gemini_model, 'Sentry:', s.sentry_enabled)\"",
    ],
    verification: "Confirms environment validation runs without leaking any secret key value to stdout.",
  },
  {
    stepNumber: 3,
    title: "Build & Unit-Test Modular Tools",
    summary:
      "Implement the four modular tools — AST-safe calculator, timezone-aware datetime, Gemini text summarizer, and Search-grounded research — and connect them through tools/registry.py.",
    files: [
      "tools/calculator.py",
      "tools/datetime_tool.py",
      "tools/summarizer.py",
      "tools/research_tool.py",
      "tools/registry.py",
    ],
    commands: [
      "python3 -m unittest discover -s tests -v",
    ],
    verification: "All calculator, invalid-expression, timezone, and analytics unit tests pass before wiring the LLM loop.",
  },
  {
    stepNumber: 4,
    title: "Build Agent Core & Honest Analytics Store",
    summary:
      "Connect Google Gemini (`google-genai`) tool calling with multi-turn memory, graceful error handling, real usage_metadata token counting (separating API measurements from estimates), and local JSONL analytics.",
    files: ["analytics/metrics_store.py", "agent/obsyra_agent.py"],
    commands: [
      "python3 -m py_compile analytics/metrics_store.py agent/obsyra_agent.py",
    ],
    verification: "Each execution records real wall-clock latency, tool outcomes, and exact Gemini usage metadata.",
  },
  {
    stepNumber: 5,
    title: "Launch Black & Grey Monochrome Streamlit UI",
    summary:
      "Apply OBSYRA's pure black and grey monochrome styling in ui/styles.py and launch app.py with live agent status updates, tool output cards, span trace inspection, and the real-time Analytics tab.",
    files: ["ui/styles.py", "app.py"],
    commands: [
      "streamlit run app.py",
    ],
    verification: "Open http://localhost:8501, test a math + timezone prompt, then inspect your live trace in Sentry Performance -> Traces.",
  },
  {
    stepNumber: 6,
    title: "Version Control on GitHub (Safely)",
    summary:
      "Verify .env is ignored by .gitignore so secrets never reach GitHub, run the full test suite, and push your clean modular OBSYRA repository.",
    files: ["tests/test_tools.py"],
    commands: [
      "git init",
      "echo '.env\n.venv/\n__pycache__/\n.obsyra_history.jsonl' > .gitignore",
      "git status   # Confirm .env is NOT listed",
      "git add . && git commit -m 'Initial OBSYRA AI Agent with Gemini and Sentry tracing'",
    ],
    verification: "Check `git status` to ensure `.env` and `.venv/` are excluded before pushing to GitHub.",
  },
];

function safeReadBlueprintFile(relPath: string): string {
  const resolved = path.resolve(PYTHON_ROOT, relPath);
  if (!resolved.startsWith(PYTHON_ROOT + path.sep)) {
    throw new Error("Invalid blueprint path.");
  }
  if (!fs.existsSync(resolved)) {
    return "# File not found on disk.";
  }
  return fs.readFileSync(resolved, "utf-8");
}

export function getPythonBlueprintPayload(): {
  projectName: string;
  tagline: string;
  rootFolder: string;
  steps: BlueprintGuideStep[];
  files: BlueprintFile[];
} {
  const files: BlueprintFile[] = BLUEPRINT_MANIFEST.map((entry) => {
    const dir = path.dirname(entry.relPath);
    return {
      path: entry.relPath,
      directory: dir === "." ? "obsyra/" : `obsyra/${dir}/`,
      title: entry.title,
      purpose: entry.purpose,
      language: entry.language,
      stepNumber: entry.stepNumber,
      content: safeReadBlueprintFile(entry.relPath),
    };
  });

  return {
    projectName: "OBSYRA",
    tagline: "See Beyond Execution.",
    rootFolder: "obsyra/",
    steps: BLUEPRINT_GUIDE_STEPS,
    files,
  };
}

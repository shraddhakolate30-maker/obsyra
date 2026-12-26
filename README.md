# OBSYRA

**See Beyond Execution.**

OBSYRA is a full-stack AI agent observability platform powered by **Google Gemini** (`@google/genai` Interactions API), **Express + React + TypeScript**, and **Sentry Agent Tracing** (`@sentry/node`). It also includes a parallel modular **Python + Streamlit + Sentry** reference application in [`python_obsyra/`](python_obsyra/).

Every agent run is instrumented end to end—capturing multi-hop Gemini reasoning calls, deterministic tool executions, exact wall-clock latency, token attribution, and controlled error spans—without fabricating metrics or hiding failures.

---

## What Problem OBSYRA Solves

When AI agents call external tools in multi-step loops, teams often lose visibility into *why* a run was slow, expensive, or wrong:

- **Opaque latency:** Was time spent in LLM reasoning, a slow tool, or retries?
- **Silent tool errors:** Did a calculation or timezone lookup fail quietly inside the loop?
- **Unattributed token usage:** Which counts came from the Gemini API versus estimates?
- **Disconnected telemetry:** How do local traces relate to production observability in Sentry?

OBSYRA addresses these gaps by wrapping every `gen_ai.invoke_agent`, `gen_ai.chat`, and `gen_ai.execute_tool` step in structured parent-child spans, exposing real measurements inside a monochrome dashboard, and forwarding traces and exceptions to Sentry Cloud when configured.

---

## Key Features

### Implemented Features

- **Dashboard (Overview):** 8 real-time session KPIs (Total, Successful, and Failed Executions, Success Rate, Average Latency with P95, Total Tokens with API/estimated split, Sentry Delivery status, and Active Gemini Model), Recent Executions list, Tool Usage Summary, live System Health check (`/api/health`), and quick navigation to every workspace view.
- **Agent Console:** Real-time Server-Sent Events (SSE) prompt execution with multi-turn session memory, live stage/span updates, collapsible tool call arguments and results, URL citations, and starter prompts (including a controlled error-capture prompt).
- **4 Registered Agent Tools (`server/tools.ts`):**
  - `calculator` — Safe recursive-descent arithmetic parser (`+`, `-`, `*`, `/`, `%`, `^`, constants, and math functions; no `eval()` or `Function()`).
  - `get_current_datetime` — Real IANA timezone formatting with optional day-offset calculation.
  - `summarize_text` — Gemini-powered summarization with word count, sentence count, and compression percentage.
  - `basic_research` — Google Search-grounded research returning structured findings and verified HTTP/HTTPS source citations.
- **Analytics:** Detailed execution metrics, latency chart, token source attribution (`api_reported` vs `estimated` / `mixed`), tool usage breakdown, search/status filtering, and JSON export.
- **Trace Explorer & Span Waterfall:** Inspect individual trace IDs, parent-child span hierarchies (`gen_ai.invoke_agent` → `gen_ai.chat` / `gen_ai.execute_tool`), per-span attributes, error stripes, and trace JSON download.
- **Sentry Agent Tracing (`server/sentryTracing.ts`):** Single guarded `@sentry/node` initialization with strict DSN URL validation. When a valid `SENTRY_DSN` is present, spans and exceptions are forwarded outbound to Sentry Cloud; when omitted or invalid, OBSYRA records full local spans in memory without crashing.
- **Python Blueprint:** In-app viewer for browsing, copying, and downloading the parallel `python_obsyra/` Streamlit + Sentry codebase alongside a step-by-step setup guide.
- **Settings:** Client-side preferences persisted in `localStorage` (Default Landing View and Reduced Motion), AI model metadata, read-only boolean API configuration status (no secrets exposed), Sentry runtime info, and live System Health diagnostics.
- **Monochrome Design System:** Pure black, grey, and white interface designed for low-distraction inspection across desktop and mobile viewports.

### Planned / Future Improvements (Not Yet Implemented)

- **Sentry Cloud read-back API integration** (`SENTRY_AUTH_TOKEN` + backend proxy) to pull historical cloud traces/issues directly into Trace Explorer.
- **User authentication & multi-workspace isolation** for team deployments.
- **Remote database adapters** (e.g., PostgreSQL / Firestore) for multi-instance cloud hosting alongside local SQLite.
- **Additional agent tools** (code sandbox, file ingestion, webhook connectors) and prompt evaluation benchmarks.
- **Automated end-to-end browser tests** (Playwright) and CI/CD workflow for builds, linting, and screenshot regression checks.

---

## Important Limitations & Transparency Notes

- **Local SQLite persistence:** The Node.js backend persists completed executions, tool calls, citations, errors, and trace spans to a local SQLite database (`data/obsyra.db`, schema `v1`, using Node.js built-in `node:sqlite` with WAL mode). History survives server restarts. If SQLite cannot be opened or written, OBSYRA degrades gracefully to an in-memory fallback (max 200 records) without crashing the agent. (The Python reference app writes local JSONL records via `python_obsyra/analytics/metrics_store.py`.)
- **One-way Sentry integration:** Outbound forwarding of spans and exceptions to **Sentry Cloud** works when a valid `SENTRY_DSN` is set. **Cloud read-back from Sentry's REST API is not implemented.** Dashboard, Analytics, Trace Explorer, and Span Waterfall display locally persisted SQLite records only.
- **Google Search Grounding quota:** The `basic_research` tool uses Gemini Google Search Grounding, which may return HTTP `429` (`too_many_requests`) if the configured `GEMINI_API_KEY` lacks grounding quota.
- **No secrets persisted or exposed:** API endpoints (`/api/health`, `/api/analytics`) return boolean flags only, and exact matches of runtime secrets (`GEMINI_API_KEY`, `SENTRY_DSN`, `SENTRY_AUTH_TOKEN`) are redacted before any execution text or error message is saved to SQLite.

---

## Architecture Overview

![OBSYRA System Architecture](docs/architecture.svg)

```mermaid
flowchart LR
  subgraph FE["Frontend (React 19 + Vite + Tailwind v4)"]
    UI["Dashboard · Agent Console · Analytics\nTrace Explorer · Span Waterfall\nPython Blueprint · Settings"]
  end

  subgraph BE["Backend (Express + TypeScript, port 3000)"]
    API["REST & SSE API (server.ts)"]
    RUNNER["Agent Runner\n(server/agentRunner.ts)"]
    TOOLS["Tools Registry\n(calculator, datetime,\nsummarize, research)"]
    STORE["SQLite Execution Store\n(data/obsyra.db · schema v1\nin-memory fallback on error)"]
    TRACING["Sentry Tracing Module\n(server/sentryTracing.ts)"]
  end

  subgraph EXT["External Services"]
    GEMINI["Google Gemini API\n(gemini-helium via Interactions API)"]
    SEARCH["Google Search Grounding"]
    SENTRY["Sentry Cloud (Optional)\nOutbound only · No read-back"]
  end

  UI -- "HTTP / SSE" --> API
  API --> RUNNER
  RUNNER --> TOOLS
  RUNNER --> STORE
  RUNNER --> TRACING
  TOOLS --> TRACING
  RUNNER --> GEMINI
  TOOLS --> SEARCH
  TRACING -. "One-way (if valid SENTRY_DSN)" .-> SENTRY
```

### How Each Layer Works

- **Frontend (`src/`):** Single-page React 19 application styled with Tailwind CSS v4. State syncs with backend REST endpoints and streams live execution stages/spans from `POST /api/agent/run-stream` over Server-Sent Events.
- **Backend (`server.ts`):** Express server that serves API routes and mounts Vite middleware in development (or `dist/` in production) on port `3000`.
- **Agent (`server/agentRunner.ts`):** Orchestrates multi-hop Interactions API calls (up to 5 hops per prompt), preserves session step history in memory, gracefully feeds structured tool errors back to Gemini for recovery, and tracks token usage provenance.
- **Tools (`server/tools.ts`):** Exposes strict function declarations for Gemini and executes each tool safely with input validation (no `eval()`).
- **Analytics & Persistence (`server/database.ts`, `server/executionStore.ts`):** Stores completed executions across normalized SQLite tables (`schema_migrations`, `executions`, `tool_calls`, `trace_spans`) with parameterized queries, atomic transactions, and WAL mode. Aggregates real counts, success rate, average/P95 latency, tool breakdowns, and token totals directly from persisted records (falling back safely to in-memory storage if SQLite fails).
- **Tracing & Sentry (`server/sentryTracing.ts`):** Validates `SENTRY_DSN` strictly as an HTTP(S) URL with a public key, host, and numeric project ID. Runs `Sentry.startSpan()` and `Sentry.captureException()` only when valid, while always recording local spans for the UI waterfall.

---

## Feature Overview & Screenshots

> **Screenshots Pending Manual Capture:** Headless browser automation (Chromium, Playwright, or Puppeteer) is not available in the build environment, so real PNG screenshots could not be captured automatically. **No mockups or fabricated images were created.** Follow the capture checklist and privacy rules in [`screenshots/README.md`](screenshots/README.md) to add genuine screenshots using the exact relative paths below.

### 1. Main Dashboard
High-level operational overview with 8 real-time session KPIs, Recent Executions, Tool Usage Summary, live System Health from `/api/health`, and quick navigation cards.

![Main Dashboard](screenshots/01-dashboard.png)

### 2. Agent Console (Successful Execution)
Interactive prompt workspace displaying a completed Gemini response, live SSE execution progress, tool arguments/outputs, token usage, and the active trace preview.

![Agent Console with Successful Execution](screenshots/02-agent-console.png)

### 3. Analytics
Detailed execution analytics populated from live session runs: KPI summary, latency bar chart, token source breakdown, tool usage table, search/status filters, and JSON export.

![Analytics with Execution Data](screenshots/03-analytics.png)

### 4. Trace Explorer
Trace list and detail inspector showing trace IDs, Sentry forwarding status (`@sentry/node`), execution status, metadata, and raw trace JSON download.

![Trace Explorer](screenshots/04-trace-explorer.png)

### 5. Span Waterfall
Hierarchical parent-child span timeline (`gen_ai.invoke_agent` → `gen_ai.chat` / `gen_ai.execute_tool`) with millisecond offsets, expandable attributes, and error highlighting.

![Span Waterfall](screenshots/05-span-waterfall.png)

### 6. Sentry Agent Tracing (Cloud View)
External Sentry.io Trace Preview or Issues screenshot confirming outbound delivery of OBSYRA agent, Gemini model, and tool spans (crop/redact org details before committing).

![Sentry Agent Tracing](screenshots/06-sentry-agent-tracing.png)

### 7. Python Blueprint
In-app browser for the parallel `python_obsyra/` Streamlit + Sentry reference modules, including copy/download actions and beginner setup steps.

![Python Blueprint](screenshots/07-python-blueprint.png)

### 8. Settings
Workspace preferences (`localStorage`), active Gemini model metadata, read-only boolean secret configuration status, Sentry environment info, and live System Health diagnostics.

![Settings Page](screenshots/08-settings.png)

---

## Technologies Used

### Main Web Application (Node.js + TypeScript)

| Layer | Technology | Version (`package.json`) |
|-------|------------|--------------------------|
| Frontend | React / React DOM | `^19.0.1` |
| Bundler / Dev | Vite | `^8.3.0` |
| Styling | Tailwind CSS / `@tailwindcss/vite` | `^4.3.3` |
| Icons | `lucide-react` | `^0.546.0` |
| Backend | Express | `^4.21.2` |
| AI SDK | `@google/genai` (Interactions API) | `^2.4.0` |
| Observability | `@sentry/node` | `^11.29.0` |
| Env Loader | `dotenv` | `^17.2.3` |
| Language / Runner | TypeScript / `tsx` | `^7.0.2` / `^4.21.0` |
| Lockfile | `bun.lock` | Lockfile v2 |

### Python Reference Application (`python_obsyra/`)

| Package | Version (`python_obsyra/requirements.txt`) | Purpose |
|---------|--------------------------------------------|---------|
| `google-genai` | `>=1.10.0` | Gemini API client |
| `streamlit` | `>=1.42.0` | Reference web UI |
| `sentry-sdk` | `>=2.22.0` | Sentry Agent Tracing & error capture |
| `python-dotenv` | `>=1.0.1` | `.env` loading |
| `tzdata` | `>=2024.2` | Cross-platform IANA timezone data |
| `pytest` | `>=8.3.0` | Test runner |

---

## Project Folder Structure

```text
.
├── README.md                          # Project documentation (this file)
├── LICENSE                            # MIT License (Copyright 2026 OBSYRA Contributors)
├── .env.example                       # Safe root environment variable template
├── .gitignore                         # Ignores deps, builds, .env*, Python venv/caches, logs
├── package.json                       # Node.js scripts and dependencies
├── bun.lock                           # Bun dependency lockfile
├── index.html                         # HTML entry point
├── metadata.json                      # App name, description, and capability flags
├── tsconfig.json                      # TypeScript compiler config
├── vite.config.ts                     # Vite build config
├── server.ts                          # Express + Vite + SSE server entry point
├── docs/
│   └── architecture.svg               # Monochrome vector architecture diagram
├── screenshots/
│   └── README.md                      # Manual screenshot checklist & privacy rules
├── server/
│   ├── agentRunner.ts                 # Multi-hop Gemini agent loop & SSE events
│   ├── database.ts                    # SQLite schema, migrations, transactions & secret redaction
│   ├── executionStore.ts              # Persistent store & analytics aggregator (w/ fallback)
│   ├── geminiClient.ts                # @google/genai client & active model config
│   ├── pythonBlueprint.ts             # Serves python_obsyra/ files to Blueprint UI
│   ├── sentryTracing.ts               # @sentry/node setup, DSN check & span collector
│   ├── tools.ts                       # Tool declarations & safe implementations
│   └── tests/
│       └── persistence.test.ts        # SQLite save, restore, analytics & fallback tests
├── src/
│   ├── main.tsx                       # React entry point
│   ├── App.tsx                        # Sidebar shell, navigation & SSE handler
│   ├── index.css                      # Tailwind v4 & monochrome theme tokens
│   ├── types/
│   │   └── obsyra.ts                  # Shared TypeScript interfaces
│   └── components/
│       ├── ObsyraLogo.tsx             # Wordmark & tagline
│       ├── DashboardView.tsx          # Overview KPIs, health & quick navigation
│       ├── AgentConsoleView.tsx       # Prompt console & live execution panel
│       ├── AnalyticsView.tsx          # Metrics, charts, filters & table
│       ├── TraceExplorerView.tsx      # Trace list, status & JSON export
│       ├── SpanWaterfall.tsx          # Parent-child span waterfall component
│       ├── PythonBlueprintView.tsx    # Reference code browser & setup guide
│       └── SettingsView.tsx           # Preferences & read-only config status
└── python_obsyra/                     # Parallel Python + Streamlit reference app
    ├── app.py                         # Streamlit entrypoint
    ├── requirements.txt               # Python dependencies
    ├── .env.example                   # Safe Python env template
    ├── README.md                      # Python-specific setup guide
    ├── config/settings.py             # Env loader & strict Sentry DSN validation
    ├── observability/sentry_setup.py  # sentry-sdk setup & local span recording
    ├── agent/obsyra_agent.py          # Python multi-turn agent loop
    ├── analytics/metrics_store.py     # Local JSONL metrics & token attribution
    ├── tools/
    │   ├── calculator.py              # AST-safe math evaluator
    │   ├── datetime_tool.py           # Timezone-aware date/time tool
    │   ├── summarizer.py              # Gemini text summarizer
    │   ├── research_tool.py           # Grounded research tool
    │   └── registry.py                # Function declarations & dispatcher
    ├── ui/styles.py                   # Monochrome CSS for Streamlit
    └── tests/test_tools.py            # Stdlib unit tests
```

---

## Installation & Setup (Beginner Friendly)

### Prerequisites

- **Node.js** `20+` (verified on `v22.24.0`)
- **npm** (bundled with Node.js) or **Bun** (matches the included `bun.lock`)
- **Python** `3.10+` *(optional — only needed to run `python_obsyra/`)*
- A **Google Gemini API Key** from [Google AI Studio](https://aistudio.google.com/apikey)
- A **Sentry DSN** *(optional)* from [sentry.io](https://sentry.io) → **Settings → Projects → Client Keys (DSN)**

### 1. Clone the Repository & Install Dependencies

```bash
git clone <your-repo-url>
cd <your-repo-folder>

# Using npm:
npm install

# Or using Bun (uses the included bun.lock):
bun install
```

### 2. Configure Environment Variables

Copy the example template and add your real keys locally:

```bash
cp .env.example .env
```

Edit `.env`:

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `GEMINI_API_KEY` | **Yes** | — | Google Gemini API key for agent reasoning, summarization, and research. |
| `SENTRY_DSN` | No | *(empty)* | Sentry project DSN. When omitted or invalid, OBSYRA records local spans only without crashing. |
| `SENTRY_ENVIRONMENT` | No | `development` | Environment label tagged on Sentry events (`development`, `staging`, `production`). |
| `APP_URL` | No | `http://localhost:3000` | Optional deployment base URL. |
| `OBSYRA_DB_PATH` | No | `./data/obsyra.db` | Optional SQLite database file path (`:memory:` supported for tests). |

> **Security reminder:** Never commit `.env`, database files (`data/*.db*`), or paste real keys/DSNs into source code or screenshots.

### Database Storage & Reset

- The SQLite database is created and migrated automatically on server startup at `data/obsyra.db` (zero extra packages required—uses Node.js built-in `node:sqlite`).
- Database files (`data/*.db`, `data/*.db-wal`, `data/*.db-shm`) are excluded from Git via `.gitignore`.
- To clear recorded history while preserving schema, use **Clear History** in the UI or `DELETE /api/executions`. To start from a fresh file, stop the server and remove `data/obsyra.db*`.

### 3. Run the Main Web Application

```bash
npm run dev
```

Open **`http://localhost:3000`** in your browser.

To run the production build locally:

```bash
npm run build
NODE_ENV=production npm start
```

> **Note:** Both `npm run dev` and `npm start` execute `tsx server.ts`. Because `tsx` is currently listed under `devDependencies` in `package.json`, install full dependencies (`npm install`) when running `npm start`.

---

## Running the Python Streamlit Reference App (`python_obsyra/`)

```bash
cd python_obsyra

# 1. Create and activate a virtual environment
python3 -m venv .venv
source .venv/bin/activate          # macOS / Linux
# .venv\Scripts\Activate.ps1       # Windows PowerShell

# 2. Install Python dependencies
pip install -r requirements.txt

# 3. Configure environment variables
cp .env.example .env
# Edit .env and set GEMINI_API_KEY (and optional SENTRY_DSN / GEMINI_MODEL)

# 4. Run unit tests
PYTHONPATH=. python3 tests/test_tools.py -v

# 5. Launch Streamlit
streamlit run app.py
```

Open **`http://localhost:8501`** in your browser. See [`python_obsyra/README.md`](python_obsyra/README.md) for additional details.

---

## Testing & Verification Commands

| Check | Command | Purpose |
|-------|---------|---------|
| TypeScript check | `npm run lint` | Runs `tsc --noEmit` across frontend and backend |
| Production build | `npm run build` | Compiles React frontend with Vite into `dist/` |
| SQLite persistence tests | `npm test` | Runs Node.js tests for saving, restoring, analytics, secret redaction & fallback |
| Python unit tests | `PYTHONPATH=python_obsyra python3 python_obsyra/tests/test_tools.py -v` | Runs 6 stdlib tests covering tools and analytics |
| Health endpoint | `curl http://localhost:3000/api/health` | Verifies server status, boolean secret flags, and storage engine |

---

## License

This project is licensed under the **MIT License** — see [`LICENSE`](LICENSE) for full details.
Copyright (c) 2026 OBSYRA Contributors.

## 🔗 Project Links

- **Live Demo:** Coming Soon
- **DEV.to Article:** Coming Soon
- 

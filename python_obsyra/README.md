# OBSYRA — See Beyond Execution.

OBSYRA is a modular Python AI Agent application powered by **Google Gemini** (`google-genai`), **Streamlit**, and **Sentry Agent Tracing** (`sentry-sdk`). It understands natural language requests, executes verified tools, captures real execution spans and exceptions, and displays honest analytics without fabricating metrics.

---

## Project Architecture & Folder Structure

```text
obsyra/
├── app.py                        # Streamlit UI entrypoint (Chat, Analytics, Traces)
├── requirements.txt              # Pinned Python dependencies
├── .env.example                  # Safe environment variable template
├── README.md                     # Setup & step-by-step developer guide
├── config/
│   └── settings.py               # Environment variable loader & validation
├── observability/
│   └── sentry_setup.py           # Sentry SDK Agent Tracing & local span recorder
├── tools/
│   ├── calculator.py             # AST-safe math evaluator (no eval())
│   ├── datetime_tool.py          # Timezone-aware date/time & offset calculator
│   ├── summarizer.py             # Gemini text summarization with compression stats
│   ├── research_tool.py          # Google Search-grounded Gemini research + citations
│   └── registry.py               # Gemini FunctionDeclaration schemas & dispatcher
├── agent/
│   └── obsyra_agent.py           # Multi-turn agent orchestration & error recovery
├── analytics/
│   └── metrics_store.py          # Real JSONL execution history & token attribution
├── ui/
│   └── styles.py                 # Black & grey monochrome CSS for Streamlit
└── tests/
    └── test_tools.py             # Unit tests for tools and analytics aggregation
```

---

## Step-by-Step Setup Guide (Beginner Friendly)

### 1. Create a Virtual Environment & Install Packages
```bash
python3 -m venv .venv
source .venv/bin/activate        # macOS / Linux
# .venv\Scripts\Activate.ps1     # Windows PowerShell

pip install -r requirements.txt
```

### 2. Obtain Your API Keys
1. **Google Gemini API Key (Required)**
   - Visit [Google AI Studio API Keys](https://aistudio.google.com/apikey)
   - Click **Create API key** and copy the key.
2. **Sentry DSN (Optional, for Cloud Agent Tracing)**
   - Sign in at [sentry.io](https://sentry.io) and create a new **Python** project.
   - Open **Settings → Projects → [Your Project] → Client Keys (DSN)** and copy the DSN URL.

### 3. Configure Environment Variables Safely
```bash
cp .env.example .env
```
Open `.env` and paste your keys:
```env
GEMINI_API_KEY=your_real_key_here
GEMINI_MODEL=gemini-2.5-flash
SENTRY_DSN=https://examplePublicKey@o0.ingest.sentry.io/0
SENTRY_ENVIRONMENT=development
```
Never commit `.env` to GitHub!

### 4. Test Each Module Before Launching
```bash
python3 -m unittest discover -s tests -v
```

### 5. Launch OBSYRA
```bash
streamlit run app.py
```
Open `http://localhost:8501` in your browser.

---

## Measurement Honesty Policy
- Every execution latency is measured with `time.perf_counter()`.
- Token counts come directly from Gemini's `usage_metadata` whenever returned (`api_reported`), and are clearly tagged `estimated` if an upstream response omits usage metadata.
- Sentry spans (`gen_ai.invoke_agent`, `gen_ai.chat`, `gen_ai.execute_tool`) are forwarded only when `SENTRY_DSN` is configured; otherwise spans are recorded locally in-process without claiming cloud delivery.

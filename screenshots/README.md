# OBSYRA Screenshots

This directory is reserved for **genuine screenshots** of the running OBSYRA application for the GitHub README.

> **Status:** Screenshot PNG files have **not** been generated yet because headless browser automation (Chromium, Playwright, Puppeteer) is unavailable in the build environment. No mockups or fabricated screenshots were created.

## Required Manual Screenshots

Start the app locally, run at least **2 prompts** in the Agent Console (one successful multi-tool run such as *"Calculate (24850 * 0.145) + sqrt(1764) and tell me the current exact time in Asia/Tokyo and America/New_York"*, and one controlled tool error prompt such as *"Compute (500 / 0)"*), then save clean `1440×900` (or similar desktop viewport) PNG screenshots using the exact filenames below:

| # | Filename | App View | What to Show |
|---|----------|----------|--------------|
| 1 | `01-dashboard.png` | **Dashboard** | All 8 KPI cards, Recent Executions, Tool Usage Summary, System Health, and Quick Navigation. |
| 2 | `02-agent-console.png` | **Agent Console** | A completed successful execution with response, tool call outputs, token metadata, and live trace side panel. |
| 3 | `03-analytics.png` | **Analytics** | Real execution metrics, latency chart, token breakdown, tool usage summary, and execution history table. |
| 4 | `04-trace-explorer.png` | **Trace Explorer** | Selected trace with trace ID, Sentry tracing status banner, trace list, and execution metadata. |
| 5 | `05-span-waterfall.png` | **Trace Explorer → Span Waterfall** | Expanded parent-child spans (`gen_ai.invoke_agent` → `gen_ai.chat` / `gen_ai.execute_tool`) showing timings and attributes (ideally including an errored tool span). |
| 6 | `06-sentry-agent-tracing.png` | **Sentry.io Cloud (Optional / External)** | Sentry Trace Preview or Issues page showing an actual forwarded OBSYRA trace with Gemini and tool spans. |
| 7 | `07-python-blueprint.png` | **Python Blueprint** | The reference architecture module browser and setup guide inside OBSYRA. |
| 8 | `08-settings.png` | **Settings** | General Settings, AI Model Configuration, API Configuration Status (booleans only), Sentry Configuration, and System Health. |

## Privacy & Security Checklist Before Committing

Before adding any screenshot to Git:
- Verify **no API keys**, `GEMINI_API_KEY`, `SENTRY_DSN`, or auth tokens appear anywhere (including browser DevTools or Sentry URLs).
- Mask or crop **personal email addresses**, organization slugs, or account avatars (especially in Sentry Cloud screenshots).
- Crop out personal browser bookmarks, desktop notifications, and unrelated tabs.
- Ensure screenshots contain **no fabricated metrics**.

"""OBSYRA — See Beyond Execution.

Main Streamlit application entrypoint combining:
1. Intelligent AI Agent Chat with live tool execution status
2. Real-time Analytics Dashboard (zero fabricated metrics)
3. Sentry Span Trace Explorer
"""

from __future__ import annotations

import streamlit as st

from agent.obsyra_agent import ObsyraAgent
from analytics.metrics_store import MetricsStore
from config.settings import load_settings
from observability.sentry_setup import init_sentry
from ui.styles import OBSYRA_CUSTOM_CSS

st.set_page_config(
    page_title="OBSYRA — See Beyond Execution",
    page_icon="◈",
    layout="wide",
    initial_sidebar_state="expanded",
)
st.markdown(OBSYRA_CUSTOM_CSS, unsafe_allow_html=True)

settings = load_settings()
sentry_active = init_sentry(settings)
store = MetricsStore(settings.history_file)

if "messages" not in st.session_state:
    st.session_state.messages = []
if "agent" not in st.session_state and settings.gemini_configured:
    st.session_state.agent = ObsyraAgent(settings=settings, store=store)

with st.sidebar:
    st.markdown('<div class="obsyra-brand">OBSYRA</div>', unsafe_allow_html=True)
    st.markdown('<div class="obsyra-tagline">See Beyond Execution.</div>', unsafe_allow_html=True)
    st.divider()

    view = st.radio(
        "Workspace",
        ["Agent Console", "Analytics Dashboard", "Trace Explorer"],
        label_visibility="collapsed",
    )

    st.divider()
    st.caption(f"Model: `{settings.gemini_model}`")
    st.caption(
        f"Sentry Tracing: {'Connected (' + settings.sentry_environment + ')' if sentry_active else 'Local Recorder (set SENTRY_DSN)'}"
    )

    if st.button("Reset Conversation", use_container_width=True):
        st.session_state.messages = []
        if "agent" in st.session_state:
            st.session_state.agent.reset_conversation()
        st.rerun()

if not settings.gemini_configured:
    st.error(
        "GEMINI_API_KEY is not configured. Copy `.env.example` to `.env`, add your Google AI Studio key, and restart Streamlit."
    )
    st.stop()

if view == "Agent Console":
    st.title("Agent Console")
    st.caption("Natural language execution with transparent tool calling and Sentry span tracing.")

    for msg in st.session_state.messages:
        with st.chat_message(msg["role"]):
            st.markdown(msg["content"])
            if msg.get("record"):
                rec = msg["record"]
                meta_tokens = rec["tokens"]
                st.caption(
                    f"Trace {rec['trace_id'][:12]} · {rec['duration_ms']} ms · "
                    f"{meta_tokens['total_tokens']} tokens ({meta_tokens['source'].replace('_', ' ')})"
                )
                if rec.get("tool_calls"):
                    with st.expander(f"Tool Executions ({len(rec['tool_calls'])})"):
                        for tc in rec["tool_calls"]:
                            st.write(f"**{tc['name']}** — {tc['status'].upper()} ({tc['duration_ms']} ms)")
                            st.json(tc.get("result") or {"error": tc.get("error")})

    prompt = st.chat_input("Ask OBSYRA to calculate, check timezones, summarize text, or research...")
    if prompt:
        st.session_state.messages.append({"role": "user", "content": prompt})
        with st.chat_message("user"):
            st.markdown(prompt)

        with st.chat_message("assistant"):
            with st.status("Running OBSYRA Agent...", expanded=True) as status_box:
                record = st.session_state.agent.run(
                    prompt,
                    on_status=lambda stage: status_box.write(stage),
                )
                if record["status"] == "success":
                    status_box.update(
                        label=f"Completed in {record['duration_ms']} ms",
                        state="complete",
                        expanded=False,
                    )
                else:
                    status_box.update(label="Execution failed", state="error", expanded=True)

            if record["status"] == "error":
                err = record["error"]
                output_text = f"Execution error ({err['type']}): {err['message']}"
                st.error(output_text)
            else:
                output_text = record["response"]
                st.markdown(output_text)

            st.session_state.messages.append(
                {"role": "assistant", "content": output_text, "record": record}
            )
            st.rerun()

elif view == "Analytics Dashboard":
    st.title("Analytics Dashboard")
    st.caption("Real execution telemetry recorded from your sessions — zero fabricated records.")

    summary = store.summarize()
    records = store.list_all()

    col1, col2, col3, col4 = st.columns(4)
    col1.metric("Total Executions", summary["total_executions"])
    col2.metric(
        "Success Rate",
        f"{summary['success_rate_pct']}%",
        f"{summary['successful_executions']} ok / {summary['failed_executions']} failed",
    )
    col3.metric("Avg Latency", f"{summary['avg_response_time_ms']} ms")
    col4.metric(
        "Total Tokens",
        f"{summary['total_tokens']:,}",
        f"{summary['api_reported_tokens']:,} API · {summary['estimated_tokens']:,} est",
    )

    if not records:
        st.info("No executions recorded yet. Run a prompt in the Agent Console to populate live analytics.")
    else:
        st.subheader("Execution History")
        table_rows = [
            {
                "Execution ID": r["id"],
                "Status": r["status"].upper(),
                "Duration (ms)": r["duration_ms"],
                "Tools": len(r.get("tool_calls", [])),
                "Tokens": r["tokens"]["total_tokens"],
                "Token Source": r["tokens"]["source"],
                "Prompt": r["prompt"][:80],
            }
            for r in records
        ]
        st.dataframe(table_rows, use_container_width=True, hide_index=True)

elif view == "Trace Explorer":
    st.title("Trace Explorer")
    st.caption("Inspect OpenTelemetry GenAI spans and exceptions captured per execution.")

    records = store.list_all()
    if not records:
        st.info("No traces recorded yet. Execute a request in Agent Console first.")
    else:
        labels = [f"{r['id']} · {r['status'].upper()} · {r['duration_ms']} ms · {r['prompt'][:48]}" for r in records]
        selected_idx = st.selectbox("Select Execution Trace", range(len(records)), format_func=lambda i: labels[i])
        rec = records[selected_idx]

        st.write(f"**Trace ID:** `{rec['trace_id']}` · **Sentry Forwarded:** `{rec['sentry_forwarded']}`")
        for sp in rec.get("spans", []):
            st.markdown(
                f"- `{sp['op']}` **{sp['name']}** — `{sp['status']}` · offset `+{sp['offset_ms']}ms` · duration `{sp['duration_ms']}ms`"
            )
            if sp.get("error"):
                st.error(f"{sp['error']['type']}: {sp['error']['message']}")

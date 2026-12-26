"""Black and Grey Monochrome SaaS Theme Styles for OBSYRA Streamlit UI."""

OBSYRA_CUSTOM_CSS = """
<style>
@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600&family=JetBrains+Mono:wght@400;500&family=Plus+Jakarta+Sans:wght@600;700&display=swap');

:root {
  --obsyra-bg: #000000;
  --obsyra-dashboard: #080808;
  --obsyra-card: #111111;
  --obsyra-secondary: #181818;
  --obsyra-border: #333333;
  --obsyra-border-subtle: #262626;
  --obsyra-text: #FFFFFF;
  --obsyra-text-secondary: #A0A0A0;
  --obsyra-text-muted: #707070;
  --obsyra-btn: #252525;
  --obsyra-btn-hover: #383838;
}

.stApp {
  background-color: var(--obsyra-bg);
  color: var(--obsyra-text);
  font-family: 'DM Sans', sans-serif;
}

h1, h2, h3 {
  font-family: 'Plus Jakarta Sans', sans-serif !important;
  letter-spacing: -0.02em;
  color: var(--obsyra-text);
}

code, pre, [data-testid="stMetricValue"] {
  font-family: 'JetBrains Mono', monospace !important;
  font-variant-numeric: tabular-nums;
}

[data-testid="stSidebar"] {
  background-color: var(--obsyra-dashboard);
  border-right: 1px solid var(--obsyra-border-subtle);
}

[data-testid="stMetric"] {
  background-color: var(--obsyra-card);
  border: 1px solid var(--obsyra-border-subtle);
  border-radius: 10px;
  padding: 16px 18px;
}

button[kind="primary"], button[kind="secondary"] {
  background-color: var(--obsyra-btn) !important;
  border: 1px solid var(--obsyra-border) !important;
  color: var(--obsyra-text) !important;
}

button[kind="primary"]:hover, button[kind="secondary"]:hover {
  background-color: var(--obsyra-btn-hover) !important;
}

.obsyra-brand {
  font-family: 'Plus Jakarta Sans', sans-serif;
  font-size: 1.35rem;
  font-weight: 700;
  color: var(--obsyra-text);
  letter-spacing: 0.08em;
}

.obsyra-tagline {
  font-size: 0.82rem;
  color: var(--obsyra-text-muted);
  margin-top: 2px;
}
</style>
"""

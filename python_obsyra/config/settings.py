"""OBSYRA configuration loader.

Reads API keys and runtime configuration exclusively from environment variables
so secrets are never hardcoded in source code.
"""

from __future__ import annotations

import os
import re
from dataclasses import dataclass
from urllib.parse import urlparse
from dotenv import load_dotenv

load_dotenv()


def is_valid_sentry_dsn(raw: str) -> bool:
    """Return True only when raw matches a valid Sentry DSN URL."""
    cleaned = (raw or "").strip()
    if not cleaned:
        return False
    parsed = urlparse(cleaned)
    return (
        parsed.scheme in {"http", "https"}
        and bool(parsed.username)
        and bool(parsed.hostname)
        and bool(re.search(r"/\d+$", parsed.path or ""))
    )


@dataclass(frozen=True)
class ObsyraSettings:
    gemini_api_key: str
    gemini_model: str
    sentry_dsn: str
    sentry_environment: str
    history_file: str

    @property
    def gemini_configured(self) -> bool:
        return bool(
            self.gemini_api_key
            and self.gemini_api_key != "your_gemini_api_key_here"
        )

    @property
    def sentry_enabled(self) -> bool:
        return is_valid_sentry_dsn(self.sentry_dsn)


def load_settings() -> ObsyraSettings:
    """Load validated settings from environment variables."""
    return ObsyraSettings(
        gemini_api_key=os.getenv("GEMINI_API_KEY", "").strip(),
        gemini_model=os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip()
        or "gemini-2.5-flash",
        sentry_dsn=os.getenv("SENTRY_DSN", "").strip(),
        sentry_environment=os.getenv("SENTRY_ENVIRONMENT", "development").strip()
        or "development",
        history_file=os.getenv("OBSYRA_HISTORY_FILE", ".obsyra_history.jsonl").strip(),
    )

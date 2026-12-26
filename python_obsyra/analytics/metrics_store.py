"""Real Execution Analytics & History Store for OBSYRA.

Never fabricates analytics or traces. Stores every real run in JSONL and
clearly distinguishes API-reported token counts from fallback character estimates.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any


class MetricsStore:
    def __init__(self, file_path: str = ".obsyra_history.jsonl") -> None:
        self.path = Path(file_path)

    def append(self, record: dict[str, Any]) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.path.open("a", encoding="utf-8") as fh:
            fh.write(json.dumps(record, ensure_ascii=False) + "\n")

    def list_all(self) -> list[dict[str, Any]]:
        if not self.path.exists():
            return []
        rows: list[dict[str, Any]] = []
        with self.path.open("r", encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line:
                    continue
                try:
                    rows.append(json.loads(line))
                except json.JSONDecodeError:
                    continue
        return list(reversed(rows))

    def clear(self) -> None:
        if self.path.exists():
            self.path.unlink()

    def summarize(self) -> dict[str, Any]:
        records = self.list_all()
        total = len(records)
        successes = sum(1 for r in records if r.get("status") == "success")
        failures = total - successes
        durations = [int(r.get("duration_ms", 0)) for r in records]
        avg_ms = round(sum(durations) / total) if total > 0 else 0

        api_tokens = 0
        est_tokens = 0
        total_tokens = 0
        for r in records:
            tok = r.get("tokens", {})
            cnt = int(tok.get("total_tokens", 0))
            total_tokens += cnt
            if tok.get("source") == "api_reported":
                api_tokens += cnt
            else:
                est_tokens += cnt

        return {
            "total_executions": total,
            "successful_executions": successes,
            "failed_executions": failures,
            "success_rate_pct": round((successes / total) * 100, 1) if total else 0.0,
            "avg_response_time_ms": avg_ms,
            "total_tokens": total_tokens,
            "api_reported_tokens": api_tokens,
            "estimated_tokens": est_tokens,
        }

"""Unit tests for OBSYRA deterministic tools and real metrics store."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from analytics.metrics_store import MetricsStore
from tools.calculator import calculator
from tools.datetime_tool import get_current_datetime


class TestObsyraTools(unittest.TestCase):
    def test_calculator_valid_expression(self) -> None:
        res = calculator("(1450 * 0.18) + sqrt(144)")
        self.assertEqual(res["result"], 273.0)

    def test_calculator_division_by_zero(self) -> None:
        with self.assertRaises(ZeroDivisionError):
            calculator("100 / 0")

    def test_calculator_blocks_unsafe_code(self) -> None:
        with self.assertRaises(ValueError):
            calculator("__import__('os').system('echo hacked')")

    def test_datetime_valid_timezone(self) -> None:
        res = get_current_datetime(timezone_name="Asia/Tokyo", offset_days=2)
        self.assertEqual(res["timezone"], "Asia/Tokyo")
        self.assertEqual(res["offset_days"], 2)
        self.assertIn("iso_utc", res)

    def test_datetime_invalid_timezone(self) -> None:
        with self.assertRaises(ValueError):
            get_current_datetime(timezone_name="Mars/Olympus_Mons")

    def test_metrics_store_real_aggregation(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            store = MetricsStore(str(Path(tmpdir) / "history.jsonl"))
            store.append(
                {
                    "id": "exec_1",
                    "status": "success",
                    "duration_ms": 420,
                    "tokens": {"total_tokens": 350, "source": "api_reported"},
                }
            )
            store.append(
                {
                    "id": "exec_2",
                    "status": "error",
                    "duration_ms": 180,
                    "tokens": {"total_tokens": 90, "source": "estimated"},
                }
            )
            summary = store.summarize()
            self.assertEqual(summary["total_executions"], 2)
            self.assertEqual(summary["successful_executions"], 1)
            self.assertEqual(summary["failed_executions"], 1)
            self.assertEqual(summary["avg_response_time_ms"], 300)
            self.assertEqual(summary["api_reported_tokens"], 350)
            self.assertEqual(summary["estimated_tokens"], 90)


if __name__ == "__main__":
    unittest.main()

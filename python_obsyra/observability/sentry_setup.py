"""Sentry Agent Tracing & Local Span Recorder for OBSYRA.

Instruments every agent execution, Gemini model call, and tool execution with
official OpenTelemetry GenAI semantic attributes and captures real exceptions.
"""

from __future__ import annotations

import time
import uuid
from contextlib import contextmanager
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Iterator

try:
    import sentry_sdk
except ImportError:  # pragma: no cover - optional in bare test environments
    sentry_sdk = None  # type: ignore[assignment]

from config.settings import ObsyraSettings

_SENTRY_INITIALIZED = False
_SENTRY_ACTIVE = False


def init_sentry(settings: ObsyraSettings) -> bool:
    """Initialize Sentry SDK when SENTRY_DSN is configured."""
    global _SENTRY_INITIALIZED, _SENTRY_ACTIVE
    if _SENTRY_INITIALIZED:
        return _SENTRY_ACTIVE

    _SENTRY_INITIALIZED = True
    if settings.sentry_enabled and sentry_sdk is not None:
        sentry_sdk.init(
            dsn=settings.sentry_dsn,
            environment=settings.sentry_environment,
            traces_sample_rate=1.0,
            send_default_pii=False,
            release="obsyra-python@1.0.0",
        )
        _SENTRY_ACTIVE = True
    else:
        _SENTRY_ACTIVE = False
    return _SENTRY_ACTIVE


@dataclass
class SpanRecord:
    span_id: str
    trace_id: str
    op: str
    name: str
    parent_span_id: str | None = None
    status: str = "running"
    started_at: str = ""
    ended_at: str = ""
    offset_ms: int = 0
    duration_ms: int = 0
    attributes: dict[str, Any] = field(default_factory=dict)
    error: dict[str, str] | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "span_id": self.span_id,
            "parent_span_id": self.parent_span_id,
            "trace_id": self.trace_id,
            "op": self.op,
            "name": self.name,
            "status": self.status,
            "started_at": self.started_at,
            "ended_at": self.ended_at,
            "offset_ms": self.offset_ms,
            "duration_ms": self.duration_ms,
            "attributes": self.attributes,
            "error": self.error,
        }


class ExecutionTracer:
    """Collects real spans for a single OBSYRA agent execution and mirrors them to Sentry."""

    def __init__(self) -> None:
        self.trace_id: str = uuid.uuid4().hex
        self._root_start_perf: float = time.perf_counter()
        self.spans: list[SpanRecord] = []
        self.sentry_forwarded: bool = _SENTRY_ACTIVE

    @contextmanager
    def span(
        self,
        *,
        op: str,
        name: str,
        parent_span_id: str | None = None,
        attributes: dict[str, Any] | None = None,
    ) -> Iterator[SpanRecord]:
        span_id = uuid.uuid4().hex[:16]
        start_perf = time.perf_counter()
        offset_ms = max(0, int((start_perf - self._root_start_perf) * 1000))
        record = SpanRecord(
            span_id=span_id,
            parent_span_id=parent_span_id,
            trace_id=self.trace_id,
            op=op,
            name=name,
            started_at=datetime.now(timezone.utc).isoformat(),
            offset_ms=offset_ms,
            attributes={"gen_ai.system": "gcp.gemini", **(attributes or {})},
        )
        self.spans.append(record)

        sentry_cm = (
            sentry_sdk.start_span(op=op, name=name)
            if _SENTRY_ACTIVE and sentry_sdk is not None
            else None
        )

        sentry_span = sentry_cm.__enter__() if sentry_cm is not None else None
        try:
            yield record
            record.status = "ok"
            if sentry_span is not None:
                for key, val in record.attributes.items():
                    sentry_span.set_data(key, val)
                sentry_span.set_status("ok")
        except Exception as exc:
            record.status = "error"
            record.error = {"type": type(exc).__name__, "message": str(exc)}
            if sentry_span is not None:
                sentry_span.set_status("internal_error")
            if _SENTRY_ACTIVE and sentry_sdk is not None:
                with sentry_sdk.push_scope() as scope:
                    scope.set_tag("obsyra.span_op", op)
                    scope.set_tag("obsyra.trace_id", self.trace_id)
                    for key, val in record.attributes.items():
                        scope.set_extra(key, val)
                    sentry_sdk.capture_exception(exc)
            raise
        finally:
            record.duration_ms = max(1, int((time.perf_counter() - start_perf) * 1000))
            record.ended_at = datetime.now(timezone.utc).isoformat()
            if sentry_cm is not None:
                sentry_cm.__exit__(None, None, None)

    def flush(self) -> None:
        if _SENTRY_ACTIVE and sentry_sdk is not None:
            sentry_sdk.flush(timeout=1.5)

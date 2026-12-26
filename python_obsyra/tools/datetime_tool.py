"""Timezone-aware Date and Time Tool for OBSYRA."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError


def get_current_datetime(
    timezone_name: str = "UTC",
    offset_days: int = 0,
) -> dict[str, Any]:
    """Return the real current date and time in the requested IANA timezone.

    Args:
        timezone_name: Valid IANA timezone string (e.g. 'UTC', 'America/New_York', 'Asia/Tokyo').
        offset_days: Optional integer days to add or subtract from today.
    """
    tz_clean = (timezone_name or "UTC").strip()
    try:
        tz = ZoneInfo(tz_clean)
    except ZoneInfoNotFoundError as exc:
        raise ValueError(
            f"Unknown IANA timezone '{tz_clean}'. Use names like 'UTC', 'America/New_York', or 'Asia/Tokyo'."
        ) from exc

    now_utc = datetime.now(timezone.utc) + timedelta(days=int(offset_days))
    local_dt = now_utc.astimezone(tz)

    return {
        "timezone": tz_clean,
        "offset_days": int(offset_days),
        "iso_utc": now_utc.isoformat(),
        "formatted_local": local_dt.strftime("%A, %B %d, %Y %I:%M:%S %p %Z"),
        "weekday": local_dt.strftime("%A"),
        "unix_epoch_seconds": int(now_utc.timestamp()),
    }

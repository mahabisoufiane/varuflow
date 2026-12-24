"""The date on the user's wall. The server runs on UTC, one or two hours behind Stockholm and Oslo."""
from __future__ import annotations

from datetime import date, datetime
from zoneinfo import ZoneInfo


def local_today() -> date:
    return datetime.now(ZoneInfo("Europe/Stockholm")).date()

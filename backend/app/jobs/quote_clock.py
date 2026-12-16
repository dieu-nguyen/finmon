"""Wall-clock schedule for the session quote poll.

The wait is checked against Asia/Ho_Chi_Minh time, not a monotonic countdown.
A laptop sleep pauses a monotonic wait, so a job due at 09:30 never fires if the
lid was closed. This loop wakes often, reads the wall clock, and runs the latest
slot that is already due.
"""

from __future__ import annotations

from collections.abc import Callable
from datetime import date, datetime
from threading import Event
from zoneinfo import ZoneInfo

from app.log import get_logger, report

log = get_logger("finmon.quotes")

ICT = ZoneInfo("Asia/Ho_Chi_Minh")
POLL_SECONDS = 1.0


def session_slots(day: date) -> list[datetime]:
    """Weekday bells: 09:00, 09:30, … 14:30, then 15:00. Weekends have none."""
    if day.weekday() >= 5:
        return []
    slots = [
        datetime(day.year, day.month, day.day, hour, minute, tzinfo=ICT)
        for hour in range(9, 15)
        for minute in (0, 30)
    ]
    slots.append(datetime(day.year, day.month, day.day, 15, 0, tzinfo=ICT))
    return slots


def due_slot(now: datetime, last: datetime | None) -> datetime | None:
    """The latest session slot at or before `now` that has not been run."""
    if now.tzinfo is None:
        now = now.replace(tzinfo=ICT)
    else:
        now = now.astimezone(ICT)
    due = [slot for slot in session_slots(now.date()) if slot <= now]
    if not due:
        return None
    slot = due[-1]
    if last is not None and last >= slot:
        return None
    return slot


def run_quote_clock(
    stop: Event,
    run: Callable[[], None],
    *,
    now_fn: Callable[[], datetime] | None = None,
    poll_seconds: float = POLL_SECONDS,
) -> None:
    clock = now_fn or (lambda: datetime.now(ICT))
    last: datetime | None = None
    while not stop.is_set():
        slot = due_slot(clock(), last)
        if slot is not None:
            last = slot
            try:
                run()
            except Exception as exc:
                report(log, "quote clock crashed error=%s: %s", type(exc).__name__, exc)
        stop.wait(poll_seconds)

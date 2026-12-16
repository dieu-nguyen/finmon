from datetime import datetime
from threading import Event
from zoneinfo import ZoneInfo

from app.jobs.quote_clock import due_slot, run_quote_clock

ICT = ZoneInfo("Asia/Ho_Chi_Minh")


def at(day: str, hour: int, minute: int) -> datetime:
    return datetime.fromisoformat(f"{day}T{hour:02d}:{minute:02d}:00").replace(tzinfo=ICT)


def test_due_slot_follows_the_wall_clock_and_skips_weekends():
    wednesday = "2026-12-16"
    assert due_slot(at(wednesday, 8, 59), None) is None
    assert due_slot(at(wednesday, 9, 0), None) == at(wednesday, 9, 0)
    assert due_slot(at(wednesday, 9, 29), at(wednesday, 9, 0)) is None
    assert due_slot(at(wednesday, 9, 30), at(wednesday, 9, 0)) == at(wednesday, 9, 30)
    assert due_slot(at(wednesday, 10, 5), None) == at(wednesday, 10, 0)
    assert due_slot(at(wednesday, 15, 0), None) == at(wednesday, 15, 0)
    assert due_slot(at(wednesday, 15, 10), at(wednesday, 15, 0)) is None
    assert due_slot(at("2026-12-13", 10, 0), None) is None


def test_clock_runs_a_due_slot_once():
    calls: list[datetime] = []
    stop = Event()
    moment = at("2026-12-16", 9, 30)

    def run():
        calls.append(moment)
        stop.set()

    run_quote_clock(stop, run, now_fn=lambda: moment, poll_seconds=0)
    assert calls == [moment]

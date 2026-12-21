"""One-time walk of stored daily bars for pattern education examples.

The live named scan keeps only a hit inside the last 10 sessions. This job
slides that same detector across earlier windows and stores each distinct
shape in pattern_history_hit. It does not write scan_hit.
"""

from __future__ import annotations

import argparse
import sys
from datetime import date, datetime, timezone

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.db import SessionLocal
from app.log import get_logger
from app.models import DailyBar, PatternHistoryHit, PatternHistoryRun, Symbol
from app.patterns.named import FRESH_SESSIONS, PATTERNS, detect, pattern_lookback
from app.patterns.windows import Window

log = get_logger("finmon.scan")

_BOARDS = ("HOSE", "HNX", "UPCOM", "UPX")
EXAMPLE_COUNT = 2
_CHART_BEFORE = 15
_CHART_AFTER = 25
_VOLUME_SESSIONS = 3


def shape_key(swings: dict | None) -> str:
    points = (swings or {}).get("points") or []
    return "|".join(f"{point.get('role')}:{point.get('date')}" for point in points)


def _better(candidate: dict, current: dict) -> bool:
    if candidate["state"] == "confirmed" and current["state"] != "confirmed":
        return True
    if candidate["state"] != "confirmed" and current["state"] == "confirmed":
        return False
    if candidate["window_end"] != current["window_end"]:
        return candidate["window_end"] > current["window_end"]
    return candidate["score"] > current["score"]


def _window_at(bars: list[DailyBar], end: int, length: int) -> Window:
    chosen = bars[end - length : end]
    return Window(
        closes=[float(item.close) for item in chosen],
        window_start=chosen[0].date,
        window_end=chosen[-1].date,
        highs=[float(item.high) for item in chosen],
        lows=[float(item.low) for item in chosen],
        dates=[item.date for item in chosen],
    )


def walk_ticker(bars: list[DailyBar], pattern: str) -> list[dict]:
    """Return one stored row per distinct shape on this ticker."""
    length = pattern_lookback(pattern)
    if len(bars) < length:
        return []
    found: dict[str, dict] = {}
    for end in range(length, len(bars) + 1):
        hit = detect(_window_at(bars, end, length), pattern)
        if hit is None:
            continue
        key = shape_key(hit.swings)
        if not key:
            continue
        row = {
            "score": hit.score,
            "state": hit.state,
            "window_start": hit.window_start,
            "window_end": hit.window_end,
            "swings": hit.swings,
            "shape_key": key,
        }
        current = found.get(key)
        if current is None or _better(row, current):
            found[key] = row
    return list(found.values())


def volume_avg_at(bars: list[DailyBar], window_end: date) -> float | None:
    chosen = [bar for bar in bars if bar.date <= window_end][-_VOLUME_SESSIONS:]
    if not chosen:
        return None
    return sum(int(bar.volume) for bar in chosen) / len(chosen)


def _eligible_tickers(db: Session) -> list[str]:
    rows = db.scalars(
        select(Symbol.ticker)
        .where(
            Symbol.listed.is_(True),
            Symbol.type.in_(("stock", "etf")),
            Symbol.board.in_(_BOARDS),
        )
        .order_by(Symbol.ticker)
    ).all()
    return list(rows)


def _bars_for(db: Session, ticker: str) -> list[DailyBar]:
    return list(db.scalars(select(DailyBar).where(DailyBar.ticker == ticker).order_by(DailyBar.date)).all())


def run_history_scan(db: Session, pattern: str) -> PatternHistoryRun:
    if pattern not in PATTERNS:
        raise ValueError(pattern)
    run = PatternHistoryRun(
        pattern=pattern,
        started_at=datetime.now(timezone.utc).replace(tzinfo=None),
        status="running",
        hit_count=0,
    )
    db.add(run)
    db.commit()
    db.refresh(run)
    db.execute(delete(PatternHistoryHit).where(PatternHistoryHit.pattern == pattern))
    stored = 0
    try:
        for ticker in _eligible_tickers(db):
            bars = _bars_for(db, ticker)
            for row in walk_ticker(bars, pattern):
                db.add(
                    PatternHistoryHit(
                        run_id=run.id,
                        pattern=pattern,
                        ticker=ticker,
                        score=row["score"],
                        state=row["state"],
                        window_start=row["window_start"],
                        window_end=row["window_end"],
                        swings=row["swings"],
                        shape_key=row["shape_key"],
                        volume_avg=volume_avg_at(bars, row["window_end"]),
                        sessions_after=sum(1 for bar in bars if bar.date > row["window_end"]),
                    )
                )
                stored += 1
            db.commit()
        run.status = "ok"
        run.hit_count = stored
        run.finished_at = datetime.now(timezone.utc).replace(tzinfo=None)
        db.commit()
        pick_examples(db, pattern)
        log.info("pattern history pattern=%s hits=%s", pattern, stored)
    except Exception:
        db.rollback()
        run = db.get(PatternHistoryRun, run.id)
        if run is not None:
            run.status = "error"
            run.finished_at = datetime.now(timezone.utc).replace(tzinfo=None)
            db.commit()
        raise
    db.refresh(run)
    return run


def chart_span(dates: list[date], window_start: date, window_end: date) -> tuple[date, date]:
    if not dates:
        return window_start, window_end
    start_i = next((i for i, day in enumerate(dates) if day >= window_start), 0)
    end_i = next((i for i in range(len(dates) - 1, -1, -1) if dates[i] <= window_end), len(dates) - 1)
    from_i = max(0, start_i - _CHART_BEFORE)
    to_i = min(len(dates) - 1, end_i + _CHART_AFTER)
    return dates[from_i], dates[to_i]


def _ranked(db: Session, pattern: str, *, historical: bool, state: str | None = None) -> list[PatternHistoryHit]:
    stmt = select(PatternHistoryHit).where(PatternHistoryHit.pattern == pattern)
    if historical:
        stmt = stmt.where(PatternHistoryHit.sessions_after >= FRESH_SESSIONS)
    if state is not None:
        stmt = stmt.where(PatternHistoryHit.state == state)
    stmt = stmt.order_by(
        PatternHistoryHit.score.desc(),
        PatternHistoryHit.volume_avg.desc(),
        PatternHistoryHit.ticker,
        PatternHistoryHit.window_end,
    ).limit(40)
    return list(db.scalars(stmt).all())


def _pool(db: Session, pattern: str, state: str | None = None) -> list[PatternHistoryHit]:
    return _ranked(db, pattern, historical=True, state=state) or _ranked(db, pattern, historical=False, state=state)


def _take(pool: list[PatternHistoryHit], seen: set[str]) -> PatternHistoryHit | None:
    for row in pool:
        if row.ticker not in seen:
            return row
    return pool[0] if pool else None


def picked_examples(db: Session, pattern: str) -> list[PatternHistoryHit]:
    """Rows marked for the lesson. Forming first, then confirmed."""
    rows = list(
        db.scalars(
            select(PatternHistoryHit).where(
                PatternHistoryHit.pattern == pattern,
                PatternHistoryHit.is_picked.is_(True),
            )
        ).all()
    )
    order = {"forming": 0, "confirmed": 1}
    rows.sort(key=lambda row: (order.get(row.state, 2), row.ticker, row.window_end))
    return rows


def pick_examples(db: Session, pattern: str) -> list[PatternHistoryHit]:
    """Mark the lesson examples and clear the previous marks for this pattern."""
    chosen = choose_examples(db, pattern)
    chosen_ids = {row.id for row in chosen}
    current = db.scalars(
        select(PatternHistoryHit).where(
            PatternHistoryHit.pattern == pattern,
            PatternHistoryHit.is_picked.is_(True),
        )
    ).all()
    for row in current:
        if row.id not in chosen_ids:
            row.is_picked = False
    for row in chosen:
        row.is_picked = True
    db.commit()
    return chosen


def choose_examples(db: Session, pattern: str, limit: int = EXAMPLE_COUNT) -> list[PatternHistoryHit]:
    """One forming and one confirmed when both exist. Each is highest score, then 3-session volume."""
    chosen: list[PatternHistoryHit] = []
    seen: set[str] = set()
    for state in ("forming", "confirmed"):
        row = _take(_pool(db, pattern, state), seen)
        if row is None:
            continue
        chosen.append(row)
        seen.add(row.ticker)
        if len(chosen) == limit:
            return chosen
    for row in _pool(db, pattern):
        if row.ticker in seen:
            continue
        chosen.append(row)
        seen.add(row.ticker)
        if len(chosen) == limit:
            break
    return chosen


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.jobs.pattern_history")
    parser.add_argument("--pattern", help="one pattern id, or omit it when --all is set")
    parser.add_argument("--all", action="store_true", help="walk or pick every named pattern")
    parser.add_argument("--pick", action="store_true", help="mark lesson examples from stored rows, without walking bars")
    args = parser.parse_args(argv)
    if args.all == bool(args.pattern):
        print("pass --pattern NAME or --all", file=sys.stderr)
        return 2
    patterns = list(PATTERNS) if args.all else [args.pattern]
    if any(pattern not in PATTERNS for pattern in patterns):
        print(f"unknown pattern {args.pattern}", file=sys.stderr)
        return 2
    db = SessionLocal()
    failed = False
    try:
        for pattern in patterns:
            if args.pick:
                chosen = pick_examples(db, pattern)
                labels = ",".join(f"{row.ticker}:{row.state}" for row in chosen) or "none"
                print(f"{pattern} picked={labels}")
                continue
            run = run_history_scan(db, pattern)
            print(f"{run.pattern} {run.status} hits={run.hit_count}")
            if run.status != "ok":
                failed = True
    finally:
        db.close()
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())

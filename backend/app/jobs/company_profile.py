"""Refresh HOSE company overviews. Catch up on start, then again after a week.

The pass starts with the bar backfill. It reads symbols already stored and, when
that list is still empty, waits for the catalog upsert. It does not wait for
OHLC. Each call is company.overview() only. Statements already in the row stay.
"""

from __future__ import annotations

import argparse
import re
import signal
import sys
import time
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.clients.vnstock_client import VnstockClient
from app.company_cache import PROFILE_MAX_AGE, has_profile, overview_present, profile_due, save_profile
from app.config import Settings, get_settings
from app.db import SessionLocal
from app.jobs.ingest import write_watermark
from app.log import get_logger, report
from app.models import CompanyCache, Symbol

log = get_logger("finmon.company_profile")

ICT = ZoneInfo("Asia/Ho_Chi_Minh")
LOCK_NAME = "finmon_company_profile"
SOURCE = "vnstock"
JOB = "company_profile"
HOSE_TYPES = ("stock", "etf")
CATALOG_WAIT_S = 90.0
# Positive gap turns on tier pacing. Tests pass 0 so they do not sleep.
OVERVIEW_GAP_S = 1.0
PACE_FRACTION = 0.75
_WAIT_SECONDS = re.compile(r"Chờ\s+(\d+)\s+giây")
EXIT_OK = 0
EXIT_LOCK = 2
EXIT_FATAL = 3
EXIT_INTERRUPT = 130


def _naive_utc(now: datetime | None) -> datetime:
    if now is None:
        return datetime.now(timezone.utc).replace(tzinfo=None)
    if now.tzinfo is not None:
        return now.astimezone(timezone.utc).replace(tzinfo=None)
    return now


def _lock(db: Session) -> bool:
    conn = db.get_bind().connect()
    try:
        got = conn.execute(text("SELECT GET_LOCK(:name, 0)"), {"name": LOCK_NAME}).scalar()
        conn.commit()
    except Exception as exc:
        report(log, "company profile lock failed error=%s: %s", type(exc).__name__, exc)
        conn.close()
        raise
    if int(got or 0) != 1:
        conn.close()
        return False
    db.info["company_profile_lock_conn"] = conn
    return True


def _unlock(db: Session) -> None:
    conn = db.info.pop("company_profile_lock_conn", None)
    if conn is None:
        return
    try:
        conn.execute(text("SELECT RELEASE_LOCK(:name)"), {"name": LOCK_NAME})
    finally:
        conn.close()


def _pause(seconds: float, sleep_fn, stop_fn) -> bool:
    """Sleep up to `seconds`. False means the process was asked to stop."""
    remaining = seconds
    while remaining > 0:
        if stop_fn():
            return False
        step = min(1.0, remaining)
        sleep_fn(step)
        remaining -= step
    return not stop_fn()


class MinutePace:
    """Space overview calls under a share of vnstock's per-minute cap."""

    def __init__(self, per_minute: int, now_fn=None) -> None:
        self.interval = 60 / max(per_minute, 1)
        self._now = now_fn or time.monotonic
        self._next: float | None = None

    def wait(self, sleep_fn, stop_fn) -> bool:
        """False means the process was asked to stop."""
        now = self._now()
        if self._next is None:
            self._next = now
        delay = self._next - now
        if delay > 0 and not _pause(delay, sleep_fn, stop_fn):
            return False
        self._next = max(self._next, self._now()) + self.interval
        return True


def _calls_per_minute(settings: Settings) -> tuple[str, int]:
    """Community is 60/min, guest is 20/min. Stay at three quarters of that."""
    tier = "free" if settings.vnstock_api_key else "guest"
    limit = 60 if tier == "free" else 20
    try:
        from vnai.beam.auth import authenticator

        detected = authenticator.get_tier()
        if detected:
            tier = detected
        raw = authenticator.get_limits(tier).get("min")
        if raw:
            limit = int(raw)
    except Exception:
        pass
    return tier, max(int(limit * PACE_FRACTION), 1)


def _rate_limit_wait(exc: BaseException) -> float | None:
    """Seconds to wait, or None when this is not vnstock's rate-limit exit."""
    text = str(getattr(exc, "code", exc))
    if "rate limit" not in text.lower():
        return None
    match = _WAIT_SECONDS.search(text)
    if match:
        return max(float(match.group(1)), 1.0)
    return 60.0


def _hose_tickers(db: Session) -> list[str]:
    rows = db.scalars(
        select(Symbol.ticker)
        .where(Symbol.board == "HOSE", Symbol.type.in_(HOSE_TYPES))
        .order_by(Symbol.ticker)
    ).all()
    return [str(ticker) for ticker in rows]


def _wait_for_catalog(db: Session, sleep_fn, stop_fn, catalog_wait_s: float) -> list[str]:
    tickers = _hose_tickers(db)
    if tickers or catalog_wait_s <= 0:
        return tickers
    log.info("company profile waiting for symbol catalog")
    waited = 0.0
    while waited < catalog_wait_s:
        step = min(2.0, catalog_wait_s - waited)
        if not _pause(step, sleep_fn, stop_fn):
            return []
        waited += step
        db.rollback()
        tickers = _hose_tickers(db)
        if tickers:
            return tickers
    return []


def _due_split(db: Session, tickers: list[str], now: datetime) -> tuple[list[str], int]:
    if not tickers:
        return [], 0
    rows = {
        row.ticker: row
        for row in db.scalars(select(CompanyCache).where(CompanyCache.ticker.in_(tickers)))
    }
    missing: list[str] = []
    stale: list[str] = []
    for ticker in tickers:
        row = rows.get(ticker)
        payload = row.payload if row is not None else None
        fetched_at = row.fetched_at if row is not None else None
        if not profile_due(payload, fetched_at, now):
            continue
        if row is not None and has_profile(payload):
            stale.append(ticker)
        else:
            missing.append(ticker)
    due = missing + stale
    return due, len(tickers) - len(due)


def _open_client(settings: Settings, client: VnstockClient | None) -> VnstockClient:
    if client is not None:
        return client
    built = VnstockClient(settings)
    built._ensure_vnstock()
    return built


def run_once(
    db: Session,
    settings: Settings,
    client: VnstockClient | None = None,
    *,
    now: datetime | None = None,
    sleep_fn=None,
    stop_fn=None,
    catalog_wait_s: float = CATALOG_WAIT_S,
    gap_s: float = OVERVIEW_GAP_S,
) -> int:
    sleep_fn = sleep_fn or __import__("time").sleep
    stop_fn = stop_fn or (lambda: False)
    if not _lock(db):
        log.error("a company profile refresh is already running")
        return EXIT_LOCK
    current = ""
    refreshed = 0
    errors = 0
    skipped = 0
    try:
        try:
            source = _open_client(settings, client)
        except Exception as exc:
            message = f"{type(exc).__name__}: {exc}"
            report(log, "company profile unavailable error=%s", message)
            write_watermark(db, JOB, "error", message[:500], source=SOURCE)
            return EXIT_FATAL
        tickers = _wait_for_catalog(db, sleep_fn, stop_fn, catalog_wait_s)
        if stop_fn():
            write_watermark(db, JOB, "ok", "stopped", source=SOURCE)
            log.info("company profile stopped")
            return EXIT_INTERRUPT
        if not tickers:
            write_watermark(db, JOB, "ok", "no symbols", source=SOURCE)
            log.info("company profile skipped reason=no symbols")
            return EXIT_OK
        moment = _naive_utc(now)
        due, skipped = _due_split(db, tickers, moment)
        pace = None
        if gap_s > 0 and due:
            tier, per_minute = _calls_per_minute(settings)
            pace = MinutePace(per_minute)
            log.info("company profile pace tier=%s calls=%s/min", tier, per_minute)
        index = 0
        while index < len(due):
            if stop_fn():
                break
            if pace is not None and not pace.wait(sleep_fn, stop_fn):
                break
            ticker = due[index]
            current = ticker
            try:
                overview = source.overview(ticker)
            except SystemExit as exc:
                delay = _rate_limit_wait(exc)
                if delay is None:
                    raise
                log.warning("company profile ticker=%s outcome=limited wait=%ss", ticker, int(delay))
                if not _pause(delay, sleep_fn, stop_fn):
                    break
                continue
            except Exception as exc:
                delay = _rate_limit_wait(exc)
                if delay is not None:
                    log.warning("company profile ticker=%s outcome=limited wait=%ss", ticker, int(delay))
                    if not _pause(delay, sleep_fn, stop_fn):
                        break
                    continue
                errors += 1
                log.warning(
                    "company profile ticker=%s outcome=error reason=%s",
                    ticker,
                    type(exc).__name__,
                )
                index += 1
                continue
            if not overview_present(overview):
                errors += 1
                log.warning("company profile ticker=%s outcome=empty", ticker)
                index += 1
                continue
            save_profile(db, ticker, overview, moment)
            refreshed += 1
            log.info("company profile ticker=%s outcome=refreshed", ticker)
            index += 1
        stopped = stop_fn()
        message = f"refreshed={refreshed} skipped={skipped} error={errors}"
        if stopped:
            message = f"stopped {message}"
            log.info("company profile %s", message)
            write_watermark(db, JOB, "ok", message, source=SOURCE)
            return EXIT_INTERRUPT
        status = "error" if errors and refreshed == 0 else "ok"
        write_watermark(db, JOB, status, message, source=SOURCE)
        log.info("company profile finished %s", message)
        return EXIT_OK
    except Exception as exc:
        report(log, "company profile failed ticker=%s error=%s: %s", current or "-", type(exc).__name__, exc)
        try:
            write_watermark(db, JOB, "error", f"{type(exc).__name__}: {exc}"[:500], source=SOURCE)
        except Exception:
            db.rollback()
        return EXIT_FATAL
    finally:
        _unlock(db)


def run_follow(
    db_factory,
    settings: Settings,
    *,
    now_fn=None,
    sleep_fn=None,
    stop_fn=None,
    client: VnstockClient | None = None,
    catalog_wait_s: float = CATALOG_WAIT_S,
    gap_s: float = OVERVIEW_GAP_S,
) -> int:
    now_fn = now_fn or (lambda: datetime.now(ICT))
    sleep_fn = sleep_fn or __import__("time").sleep
    stop_fn = stop_fn or (lambda: False)
    while True:
        if stop_fn():
            return EXIT_INTERRUPT
        db = db_factory()
        try:
            code = run_once(
                db,
                settings,
                client,
                now=now_fn(),
                sleep_fn=sleep_fn,
                stop_fn=stop_fn,
                catalog_wait_s=catalog_wait_s,
                gap_s=gap_s,
            )
        finally:
            db.close()
        if stop_fn():
            return EXIT_INTERRUPT
        if code in (EXIT_FATAL, EXIT_INTERRUPT):
            return code
        nxt = now_fn() + PROFILE_MAX_AGE
        log.info("next company profile at %s", nxt.isoformat())
        while now_fn() < nxt:
            if stop_fn():
                return EXIT_INTERRUPT
            sleep_fn(1.0)
        if stop_fn():
            return EXIT_INTERRUPT


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.jobs.company_profile")
    parser.add_argument("--follow", action="store_true")
    args = parser.parse_args(argv)
    settings = get_settings()
    stopped = {"value": False}

    def stop_fn() -> bool:
        return stopped["value"]

    def _handle(_signum, _frame) -> None:
        stopped["value"] = True
        log.info("stopping after the current overview")

    signal.signal(signal.SIGINT, _handle)
    signal.signal(signal.SIGTERM, _handle)
    if args.follow:
        return run_follow(SessionLocal, settings, stop_fn=stop_fn)
    db = SessionLocal()
    try:
        return run_once(db, settings, stop_fn=stop_fn)
    finally:
        db.close()


if __name__ == "__main__":
    sys.exit(main())

"""Profile and statement clocks inside one company_cache row."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Callable

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import CompanyCache

PROFILE_MAX_AGE = timedelta(days=7)
STATEMENTS_MAX_AGE = timedelta(hours=24)


def parse_dt(value: object) -> datetime | None:
    if isinstance(value, datetime):
        parsed = value
    elif isinstance(value, str) and value.strip():
        try:
            parsed = datetime.fromisoformat(value)
        except ValueError:
            return None
    else:
        return None
    if parsed.tzinfo is not None:
        parsed = parsed.astimezone(timezone.utc).replace(tzinfo=None)
    return parsed


def _iso(at: datetime) -> str:
    if at.tzinfo is None:
        at = at.replace(tzinfo=timezone.utc)
    else:
        at = at.astimezone(timezone.utc)
    return at.isoformat()


def has_profile(payload: object) -> bool:
    if not isinstance(payload, dict):
        return False
    profile = payload.get("profile")
    if isinstance(profile, dict):
        return any(value not in (None, "", [], {}) for value in profile.values())
    if isinstance(profile, list):
        return any(isinstance(item, dict) and item for item in profile)
    return False


def statements_clock(payload: object, column_fetched_at: datetime | None) -> datetime | None:
    """When the statements were last written. A profile-only row has no clock."""
    if isinstance(payload, dict):
        stamped = parse_dt(payload.get("statements_at"))
        if stamped is not None:
            return stamped
    if not _has_statement_body(payload):
        return None
    if isinstance(payload, dict):
        stamped = parse_dt(payload.get("fetched_at"))
        if stamped is not None:
            return stamped
    return column_fetched_at if isinstance(column_fetched_at, datetime) else None


def statements_fresh(payload: object, column_fetched_at: datetime | None, now: datetime) -> bool:
    clock = statements_clock(payload, column_fetched_at)
    return clock is not None and now - clock < STATEMENTS_MAX_AGE


def profile_clock(payload: object, column_fetched_at: datetime | None) -> datetime | None:
    if not has_profile(payload):
        return None
    if isinstance(payload, dict):
        stamped = parse_dt(payload.get("profile_at"))
        if stamped is not None:
            return stamped
        stamped = parse_dt(payload.get("fetched_at"))
        if stamped is not None:
            return stamped
    return column_fetched_at if isinstance(column_fetched_at, datetime) else None


def profile_due(payload: object, column_fetched_at: datetime | None, now: datetime) -> bool:
    clock = profile_clock(payload, column_fetched_at)
    if clock is None:
        return True
    return now - clock >= PROFILE_MAX_AGE


def with_profile(payload: object, profile: Any, at: datetime) -> dict:
    merged = dict(payload) if isinstance(payload, dict) else {}
    merged["profile"] = profile
    merged["profile_at"] = _iso(at)
    return merged


def with_statements(payload: object, statements: Any, ratios: Any, at: datetime) -> dict:
    merged = dict(payload) if isinstance(payload, dict) else {}
    merged["statements"] = statements
    merged["ratios"] = ratios
    merged["statements_at"] = _iso(at)
    merged["fetched_at"] = _iso(at)
    return merged


def overview_present(overview: object) -> bool:
    if isinstance(overview, dict):
        return any(value not in (None, "", [], {}) for value in overview.values())
    if isinstance(overview, list):
        return any(isinstance(item, dict) and item for item in overview)
    return False


def save_profile(db: Session, ticker: str, profile: Any, now: datetime) -> None:
    _save(db, ticker, now, lambda payload: with_profile(payload, profile, now), touch_fetched_at=False)


def save_statements(db: Session, ticker: str, statements: Any, ratios: Any, now: datetime) -> None:
    _save(db, ticker, now, lambda payload: with_statements(payload, statements, ratios, now), touch_fetched_at=True)


def _has_statement_body(payload: object) -> bool:
    if not isinstance(payload, dict):
        return False
    statements = payload.get("statements")
    if isinstance(statements, dict):
        for key in ("income", "balance", "cashflow"):
            if statements.get(key):
                return True
    return bool(payload.get("ratios"))


def _save(
    db: Session,
    ticker: str,
    now: datetime,
    merge: Callable[[object], dict],
    *,
    touch_fetched_at: bool,
) -> None:
    for _ in range(2):
        row = db.scalar(select(CompanyCache).where(CompanyCache.ticker == ticker).with_for_update())
        payload = merge(row.payload if row is not None else {"ticker": ticker})
        payload["ticker"] = ticker
        if row is None:
            db.add(CompanyCache(ticker=ticker, payload=payload, fetched_at=now))
            try:
                db.commit()
                return
            except IntegrityError:
                db.rollback()
                continue
        row.payload = payload
        if touch_fetched_at:
            row.fetched_at = now
        db.commit()
        return

from __future__ import annotations

import threading
from datetime import datetime, timezone
from typing import NoReturn

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.clients.vnstock_client import CompanyLoad, VnstockClient
from app.company_cache import save_statements, statements_fresh
from app.config import get_settings
from app.db import get_db
from app.log import get_logger, report
from app.models import CompanyCache

log = get_logger("finmon.vnstock")

router = APIRouter(prefix="/api")

_loads_guard = threading.Lock()
_loads: dict[str, CompanyLoad] = {}


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def begin_statements_load(ticker: str) -> CompanyLoad:
    """Start the statement reads once per ticker until the 24h cache is written."""
    with _loads_guard:
        current = _loads.get(ticker)
        if current is not None and not current.stored:
            return current
        load = VnstockClient(get_settings()).start_statements(ticker)
        _loads[ticker] = load
        return load


def _store(db: Session, ticker: str, load: CompanyLoad, now: datetime) -> None:
    if load.stored or not load.ready():
        return
    with load.store_lock:
        if load.stored:
            return
        save_statements(db, ticker, load.statements(), load.ratios(), now)
        load.stored = True
    with _loads_guard:
        if _loads.get(ticker) is load:
            _loads.pop(ticker, None)


def _unavailable() -> HTTPException:
    return HTTPException(status_code=503, detail={"error": "unavailable"})


def _fail(ticker: str, part: str, exc: Exception) -> NoReturn:
    report(log, "company ticker=%s part=%s error=%s: %s", ticker, part, type(exc).__name__, exc)
    raise _unavailable() from exc


def _row(db: Session, ticker: str) -> CompanyCache | None:
    return db.get(CompanyCache, ticker)


def _payload(row: CompanyCache | None) -> dict:
    if row is None or not isinstance(row.payload, dict):
        return {}
    return row.payload


@router.get("/symbols/{ticker}/company/profile")
def company_profile(ticker: str, db: Session = Depends(get_db)) -> dict:
    """Stored overview. The profile job fills this. Opening the page does not refetch it."""
    ticker = ticker.upper()
    payload = _payload(_row(db, ticker))
    return {
        "ticker": payload.get("ticker", ticker),
        "profile": payload.get("profile", {}),
        "fetched_at": payload.get("profile_at") or payload.get("fetched_at"),
    }


@router.get("/symbols/{ticker}/company/statements")
def company_statements(ticker: str, db: Session = Depends(get_db)) -> dict:
    ticker = ticker.upper()
    now = _now()
    row = _row(db, ticker)
    payload = _payload(row)
    fetched_at = row.fetched_at if row is not None else None
    if row is not None and statements_fresh(payload, fetched_at, now):
        return {
            "ticker": payload.get("ticker", ticker),
            "statements": payload.get("statements", {}),
            "ratios": payload.get("ratios", {}),
            "fetched_at": payload.get("statements_at") or payload.get("fetched_at"),
        }
    try:
        load = begin_statements_load(ticker)
        statements = load.statements()
        ratios = load.ratios()
    except Exception as exc:
        _fail(ticker, "statements", exc)
    _store(db, ticker, load, now)
    body: dict = {"ticker": ticker, "statements": statements, "ratios": ratios}
    if load.stored:
        stored = _payload(_row(db, ticker))
        body["fetched_at"] = stored.get("statements_at") or stored.get("fetched_at")
    return body


@router.get("/symbols/{ticker}/company")
def company(ticker: str, db: Session = Depends(get_db)) -> dict:
    ticker = ticker.upper()
    company_statements(ticker, db)
    payload = _payload(_row(db, ticker))
    if payload:
        return payload
    return {"ticker": ticker, "profile": {}, "statements": {}, "ratios": {}}

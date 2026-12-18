from datetime import date, datetime
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import case, func, or_, select, union_all
from sqlalchemy.orm import Session

from app.chart_bars import INTERVALS, aggregate_candles, chart_window
from app.db import get_db
from app.models import CompanyCache, DailyBar, QuoteSnapshot, Symbol, WatchlistItem
from app.schemas import BarOut, SymbolPage, SymbolRow

router = APIRouter(prefix="/api")

_TYPES = {"stock", "etf", "index", "bond"}
_PAGE_MAX = 50
_ICT = ZoneInfo("Asia/Ho_Chi_Minh")
_SORT_SESSIONS = 7


def session_today() -> date:
    return datetime.now(_ICT).date()


def previous_session_close(bars: list[DailyBar], today: date) -> int | None:
    """Close of the session before `today`. bars are newest first."""
    if not bars:
        return None
    if bars[0].date == today:
        return bars[1].close if len(bars) > 1 else None
    return bars[0].close


def _change(last: int | None, prev: int | None) -> float | None:
    if last is None or prev is None or prev == 0:
        return None
    return (last - prev) / prev * 100.0


def _prices(snap: QuoteSnapshot | None, bars: list[DailyBar]) -> tuple[int | None, int | None, int | None]:
    """bars are newest first. Change uses the previous session close, not today's forming close."""
    volume = bars[0].volume if bars else None
    today = session_today()
    if snap is not None:
        last = snap.last
        prev = previous_session_close(bars, today)
        return last, prev, volume
    last = bars[0].close if bars else None
    prev = bars[1].close if len(bars) > 1 else None
    return last, prev, volume


def _last_and_prev(db: Session, ticker: str) -> tuple[int | None, int | None, int | None]:
    snap = db.get(QuoteSnapshot, ticker)
    bars = list(
        db.scalars(select(DailyBar).where(DailyBar.ticker == ticker).order_by(DailyBar.date.desc()).limit(2))
    )
    return _prices(snap, bars)


def _like_pattern(fragment: str) -> str:
    return fragment.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _type_clause(symbol_type: str):
    if symbol_type == "all":
        return None
    types = [part.strip().lower() for part in symbol_type.split(",") if part.strip()]
    if not types or any(part not in _TYPES for part in types):
        raise HTTPException(400, "unknown type")
    return Symbol.type.in_(types)


def _board_clause(board: str | None):
    if not board:
        return None
    code = board.strip().upper()
    if code == "UPCOM":
        return Symbol.board.in_(("UPCOM", "UPX"))
    return Symbol.board == code


def _latest_two_bars(db: Session, tickers: list[str]) -> dict[str, list[DailyBar]]:
    """Two newest bars per ticker. Each lookup is `ORDER BY date DESC LIMIT 2` on `uq_daily_bar_ticker_date`."""
    if not tickers:
        return {}
    parts = [
        select(DailyBar).where(DailyBar.ticker == ticker).order_by(DailyBar.date.desc()).limit(2) for ticker in tickers
    ]
    if len(parts) == 1:
        bars = list(db.scalars(parts[0]))
    else:
        bars = list(db.scalars(select(DailyBar).from_statement(union_all(*parts))))
    grouped: dict[str, list[DailyBar]] = {}
    for bar in bars:
        grouped.setdefault(bar.ticker, []).append(bar)
    for rows in grouped.values():
        rows.sort(key=lambda row: row.date, reverse=True)
    return grouped


def _industry_and_cap(payload: object) -> tuple[str | None, float | None]:
    if not isinstance(payload, dict):
        return None, None
    profile = payload.get("profile")
    row = profile if isinstance(profile, dict) else None
    if row is None and isinstance(profile, list):
        row = next((item for item in profile if isinstance(item, dict)), None)
    if not isinstance(row, dict):
        return None, None
    sector = row.get("sector")
    industry = sector.strip() if isinstance(sector, str) and sector.strip() else None
    raw = row.get("market_cap")
    market_cap: float | None = None
    if isinstance(raw, bool):
        market_cap = None
    elif isinstance(raw, (int, float)):
        market_cap = float(raw)
    elif isinstance(raw, str) and raw.strip():
        try:
            market_cap = float(raw)
        except ValueError:
            market_cap = None
    return industry, market_cap


def _company_facts(db: Session, tickers: list[str]) -> dict[str, tuple[str | None, float | None]]:
    if not tickers:
        return {}
    rows = db.scalars(select(CompanyCache).where(CompanyCache.ticker.in_(tickers)))
    return {row.ticker: _industry_and_cap(row.payload) for row in rows}


def _symbol_row(
    row: Symbol,
    pinned: bool,
    snap: QuoteSnapshot | None,
    bars: list[DailyBar],
    company: tuple[str | None, float | None] = (None, None),
) -> SymbolRow:
    last, prev, volume = _prices(snap, bars)
    industry, market_cap = company
    return SymbolRow(
        ticker=row.ticker,
        name=row.name,
        board=row.board,
        type=row.type,
        listed=row.listed,
        last=last,
        change=_change(last, prev),
        volume=volume,
        industry=industry,
        market_cap=market_cap,
        watchlist=pinned,
    )


@router.get("/symbols", response_model=SymbolPage)
def list_symbols(
    db: Session = Depends(get_db),
    symbol_type: str = Query(default="stock", alias="type"),
    board: str | None = None,
    q: str | None = None,
    watchlist: bool | None = None,
    limit: int = Query(default=_PAGE_MAX, ge=1, le=_PAGE_MAX),
    offset: int = Query(default=0, ge=0),
) -> SymbolPage:
    clauses = []
    type_clause = _type_clause(symbol_type)
    if type_clause is not None:
        clauses.append(type_clause)
    board_clause = _board_clause(board)
    if board_clause is not None:
        clauses.append(board_clause)
    rank = None
    query = (q or "").strip()
    if query:
        qu = query.upper()
        escaped = _like_pattern(qu)
        prefix = f"{escaped}%"
        contains = f"%{escaped}%"
        ticker_u = func.upper(Symbol.ticker)
        name_u = func.upper(Symbol.name)
        clauses.append(
            or_(
                ticker_u == qu,
                ticker_u.like(prefix, escape="\\"),
                name_u.like(contains, escape="\\"),
            )
        )
        rank = case((ticker_u == qu, 0), (ticker_u.like(prefix, escape="\\"), 1), else_=2)

    stmt = select(Symbol, WatchlistItem.ticker).outerjoin(WatchlistItem, WatchlistItem.ticker == Symbol.ticker)
    count_stmt = select(func.count()).select_from(Symbol)
    if watchlist:
        stmt = stmt.where(WatchlistItem.ticker.is_not(None))
        count_stmt = count_stmt.join(WatchlistItem, WatchlistItem.ticker == Symbol.ticker)
    if clauses:
        stmt = stmt.where(*clauses)
        count_stmt = count_stmt.where(*clauses)
    # One newest date per ticker on uq_daily_bar_ticker_date, then that bar's volume.
    # A per-symbol ORDER BY date DESC inside the sort filesorts each ticker's history.
    ranked = select(
        DailyBar.ticker.label("ticker"),
        DailyBar.volume.label("volume"),
        func.row_number().over(partition_by=DailyBar.ticker, order_by=DailyBar.date.desc()).label("rn"),
    ).subquery()
    avg_volume = (
        select(ranked.c.ticker.label("ticker"), func.avg(ranked.c.volume).label("avg_volume"))
        .where(ranked.c.rn <= _SORT_SESSIONS)
        .group_by(ranked.c.ticker)
        .subquery()
    )
    stmt = stmt.outerjoin(avg_volume, avg_volume.c.ticker == Symbol.ticker)
    pinned_first = case((WatchlistItem.ticker.is_not(None), 0), else_=1)
    if rank is not None:
        stmt = stmt.order_by(rank, pinned_first, avg_volume.c.avg_volume.desc(), Symbol.ticker)
    else:
        stmt = stmt.order_by(pinned_first, avg_volume.c.avg_volume.desc(), Symbol.ticker)

    total = int(db.scalar(count_stmt) or 0)
    page = db.execute(stmt.limit(limit).offset(offset)).all()
    tickers = [row.ticker for row, _pinned in page]
    snaps: dict[str, QuoteSnapshot] = {}
    bars_by: dict[str, list[DailyBar]] = {}
    if tickers:
        snaps = {
            snap.ticker: snap
            for snap in db.scalars(select(QuoteSnapshot).where(QuoteSnapshot.ticker.in_(tickers)))
        }
        bars_by = _latest_two_bars(db, tickers)
    companies = _company_facts(db, tickers)
    items = [
        _symbol_row(
            row,
            pinned is not None,
            snaps.get(row.ticker),
            bars_by.get(row.ticker, []),
            companies.get(row.ticker, (None, None)),
        )
        for row, pinned in page
    ]
    return SymbolPage(items=items, total=total, limit=limit, offset=offset)


@router.get("/symbols/{ticker}", response_model=SymbolRow)
def get_symbol(ticker: str, db: Session = Depends(get_db)) -> SymbolRow:
    ticker = ticker.upper()
    row = db.get(Symbol, ticker)
    if row is None:
        raise HTTPException(404, "unknown ticker")
    pinned = db.get(WatchlistItem, ticker) is not None
    last, prev, volume = _last_and_prev(db, ticker)
    industry, market_cap = _company_facts(db, [ticker]).get(ticker, (None, None))
    return SymbolRow(
        ticker=row.ticker,
        name=row.name,
        board=row.board,
        type=row.type,
        listed=row.listed,
        last=last,
        change=_change(last, prev),
        volume=volume,
        industry=industry,
        market_cap=market_cap,
        watchlist=pinned,
    )


@router.get("/symbols/{ticker}/bars", response_model=list[BarOut])
def symbol_bars(
    ticker: str,
    db: Session = Depends(get_db),
    from_: date | None = Query(default=None, alias="from"),
    to: date | None = None,
    months: int | None = Query(default=None),
    interval: str = Query(default="day"),
) -> list[BarOut]:
    ticker = ticker.upper()
    if db.get(Symbol, ticker) is None and db.scalars(select(DailyBar).where(DailyBar.ticker == ticker)).first() is None:
        raise HTTPException(404, "unknown ticker")
    size = interval.strip().lower()
    if size not in INTERVALS:
        raise HTTPException(400, "invalid interval")
    try:
        from_, to = chart_window(db, ticker, from_, to, months)
    except ValueError as exc:
        raise HTTPException(400, "invalid months") from exc
    bars = db.scalars(
        select(DailyBar)
        .where(DailyBar.ticker == ticker, DailyBar.date >= from_, DailyBar.date <= to)
        .order_by(DailyBar.date)
    ).all()
    return [
        BarOut(
            date=candle.date,
            open=candle.open,
            high=candle.high,
            low=candle.low,
            close=candle.close,
            volume=candle.volume,
            value=candle.value,
        )
        for candle in aggregate_candles(bars, size)
    ]

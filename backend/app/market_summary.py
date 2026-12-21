"""HOSE breadth and turnover for the pinned strip, on VNINDEX session dates only.

A session date is a VNINDEX bar from the official DNSE history or from today's
quote candle. Stock and ETF bars on those dates use the same two sources.
"""

from datetime import date, datetime

from sqlalchemy import Date, and_, case, func, literal, select, union_all
from sqlalchemy.orm import Session

from app.models import CompanyCache, DailyBar, Symbol
from app.schemas import MarketDayOut, MarketIndexOut, MarketIndustryOut, MarketSummaryOut

INDEX = "VNINDEX"
VN30 = "VN30"
SOURCES = ("dnse", "quote")
HOSE_TYPES = ("stock", "etf")
INDUSTRY_SESSIONS = 7
OTHER = "Other"


def _points(stored: int) -> float:
    return round(stored / 100, 2)


def _as_date(value: object) -> date:
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    return date.fromisoformat(str(value)[:10])


def _latest_stored_bar(db: Session) -> date | None:
    """Newest daily_bar date. Group by ticker so the (ticker, date) index can answer it."""
    newest = select(func.max(DailyBar.date).label("last_date")).group_by(DailyBar.ticker).subquery()
    value = db.scalar(select(func.max(newest.c.last_date)))
    return None if value is None else _as_date(value)


def _calendar(db: Session, sessions: int) -> list[tuple[date, int]]:
    rows = db.execute(
        select(DailyBar.date, DailyBar.close)
        .where(DailyBar.ticker == INDEX, DailyBar.source.in_(SOURCES))
        .order_by(DailyBar.date.desc())
        .limit(sessions + 1)
    ).all()
    return [(_as_date(row.date), int(row.close)) for row in reversed(rows)]


def _window(calendar: list[tuple[date, int]], sessions: int) -> tuple[list[tuple[date, int]], tuple[date, int] | None]:
    if len(calendar) > sessions:
        return calendar[-sessions:], calendar[-(sessions + 1)]
    return calendar, None


def _move(last: int, previous: int | None) -> tuple[float | None, float | None]:
    """Session change in index points. `last` and `previous` are stored hundredths."""
    if previous is None:
        return None, None
    change = round((last - previous) / 100, 2)
    pct = None if previous == 0 else round((last - previous) / previous * 100, 2)
    return change, pct


def _index_series(db: Session, ticker: str, days: list[date], previous: date | None) -> MarketIndexOut:
    if not days:
        return MarketIndexOut()
    wanted = list(days)
    if previous is not None and previous not in wanted:
        wanted = [previous, *wanted]
    rows = db.execute(
        select(DailyBar.date, DailyBar.close).where(
            DailyBar.ticker == ticker,
            DailyBar.source.in_(SOURCES),
            DailyBar.date.in_(wanted),
        )
    ).all()
    by_day = {_as_date(row.date): int(row.close) for row in rows}
    closes = [_points(by_day[day]) for day in days if day in by_day]
    last = by_day.get(days[-1])
    if last is None:
        return MarketIndexOut(closes=closes)
    change, pct = _move(last, by_day.get(previous) if previous is not None else None)
    return MarketIndexOut(close=_points(last), change=change, change_pct=pct, closes=closes)


def _dates(dates: list[date]):
    parts = [select(literal(day, type_=Date).label("d")) for day in dates]
    return parts[0].subquery("days") if len(parts) == 1 else union_all(*parts).subquery("days")


def _session_rows(db: Session, pairs: list[tuple[date, date | None]], dates: list[date]) -> dict[date, tuple[int, int, int, int]]:
    if not pairs:
        return {}
    parts = [
        select(
            literal(day, type_=Date).label("session_date"),
            literal(prev, type_=Date).label("prev_date"),
        )
        for day, prev in pairs
    ]
    sessions = parts[0].subquery("sess") if len(parts) == 1 else union_all(*parts).subquery("sess")
    # Equality on (ticker, date) uses uq_daily_bar_ticker_date. A date IN-list ref on ticker alone walks each name's history.
    days = _dates(dates)
    bars = (
        select(
            DailyBar.ticker.label("ticker"),
            DailyBar.date.label("date"),
            DailyBar.close.label("close"),
            DailyBar.value.label("value"),
        )
        .select_from(Symbol)
        .join(days, literal(True))
        .join(DailyBar, and_(DailyBar.ticker == Symbol.ticker, DailyBar.date == days.c.d))
        .where(
            DailyBar.source.in_(SOURCES),
            Symbol.board == "HOSE",
            Symbol.type.in_(HOSE_TYPES),
        )
        .prefix_with("STRAIGHT_JOIN")
        .subquery("bars")
    )
    curr = bars.alias("curr")
    prev = bars.alias("prev")
    counted = and_(prev.c.close.is_not(None), curr.c.close.is_not(None))
    rows = db.execute(
        select(
            sessions.c.session_date,
            func.coalesce(func.sum(case((and_(counted, curr.c.close > prev.c.close), 1), else_=0)), 0),
            func.coalesce(func.sum(case((and_(counted, curr.c.close < prev.c.close), 1), else_=0)), 0),
            func.coalesce(func.sum(case((and_(counted, curr.c.close == prev.c.close), 1), else_=0)), 0),
            func.coalesce(func.sum(curr.c.value), 0),
        )
        .select_from(sessions)
        .outerjoin(curr, curr.c.date == sessions.c.session_date)
        .outerjoin(prev, and_(prev.c.ticker == curr.c.ticker, prev.c.date == sessions.c.prev_date))
        .group_by(sessions.c.session_date)
    ).all()
    return {
        _as_date(row[0]): (int(row[1] or 0), int(row[2] or 0), int(row[3] or 0), int(row[4] or 0)) for row in rows
    }


def _sector(payload: object) -> str | None:
    if not isinstance(payload, dict):
        return None
    profile = payload.get("profile")
    row = profile if isinstance(profile, dict) else None
    if row is None and isinstance(profile, list):
        row = next((item for item in profile if isinstance(item, dict)), None)
    if not isinstance(row, dict):
        return None
    sector = row.get("sector")
    if isinstance(sector, str) and sector.strip():
        return sector.strip()
    return None


def _volume_by_ticker(db: Session, dates: list[date]) -> dict[str, int]:
    if not dates:
        return {}
    days = _dates(dates)
    rows = db.execute(
        select(DailyBar.ticker, func.coalesce(func.sum(DailyBar.volume), 0))
        .select_from(Symbol)
        .join(days, literal(True))
        .join(DailyBar, and_(DailyBar.ticker == Symbol.ticker, DailyBar.date == days.c.d))
        .where(
            DailyBar.source.in_(SOURCES),
            Symbol.board == "HOSE",
            Symbol.type.in_(HOSE_TYPES),
        )
        .group_by(DailyBar.ticker)
        .prefix_with("STRAIGHT_JOIN")
    ).all()
    return {str(ticker): int(total or 0) for ticker, total in rows if int(total or 0) > 0}


def _industries(db: Session, dates: list[date]) -> list[MarketIndustryOut]:
    """Average daily share volume over these sessions, summed by company-cache sector."""
    totals = _volume_by_ticker(db, dates)
    if not totals or not dates:
        return []
    sectors = {
        row.ticker: _sector(row.payload)
        for row in db.scalars(select(CompanyCache).where(CompanyCache.ticker.in_(list(totals))))
    }
    sessions = len(dates)
    summed: dict[str, float] = {}
    for ticker, volume in totals.items():
        name = sectors.get(ticker) or OTHER
        summed[name] = summed.get(name, 0.0) + volume / sessions
    ranked = sorted(summed.items(), key=lambda item: (-item[1], item[0]))
    return [MarketIndustryOut(name=name, volume=round(volume, 2)) for name, volume in ranked]


def market_summary(db: Session, sessions: int) -> MarketSummaryOut:
    calendar = _calendar(db, sessions)
    window, prior = _window(calendar, sessions)
    stored = _latest_stored_bar(db)
    if not window:
        return MarketSummaryOut(sessions=sessions, as_of=stored, index=MarketIndexOut(), days=[])

    pairs: list[tuple[date, date | None]] = []
    previous = prior[0] if prior else None
    for day, _close in window:
        pairs.append((day, previous))
        previous = day
    dates = [day for day, _prev in pairs]
    if prior is not None:
        dates.append(prior[0])
    counts = _session_rows(db, pairs, dates)

    last_day, last = window[-1]
    previous_close = window[-2][1] if len(window) > 1 else (prior[1] if prior else None)
    previous_day = window[-2][0] if len(window) > 1 else (prior[0] if prior else None)
    change, change_pct = _move(last, previous_close)
    days = []
    for day, _close in window:
        up, down, flat, value = counts.get(day, (0, 0, 0, 0))
        days.append(MarketDayOut(date=day, up=up, down=down, flat=flat, value=value))
    return MarketSummaryOut(
        sessions=sessions,
        as_of=stored or last_day,
        index=MarketIndexOut(
            close=_points(last),
            change=change,
            change_pct=change_pct,
            closes=[_points(close) for _day, close in window],
        ),
        vn30=_index_series(db, VN30, [day for day, _close in window], previous_day),
        days=days,
        industry_sessions=min(INDUSTRY_SESSIONS, len(window)),
        industries=_industries(db, [day for day, _close in window[-INDUSTRY_SESSIONS:]]),
    )

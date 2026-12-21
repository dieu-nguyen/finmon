from __future__ import annotations

import time
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.clients.dnse import DnseClient, Instrument, OhlcvBar
from app.config import Settings
from app.log import get_logger, report
from app.models import DailyBar, IngestWatermark, QuoteSnapshot, Symbol, WatchlistItem

log = get_logger("finmon.quotes")

ICT = ZoneInfo("Asia/Ho_Chi_Minh")
QUOTE_FIRST = ("VNINDEX", "VN30")
SKIP_TYPES = frozenset({"bond", "futures"})
SKIP_BOARDS = frozenset({"HCX", "DVX"})
INDEX_ATTEMPTS = 3
RETRY_WAIT_S = 2.0
_OFFLINE_MARKERS = (
    "nodename nor servname",
    "name or service not known",
    "temporary failure in name resolution",
)


def write_watermark(db: Session, job: str, status: str, message: str = "", *, source: str = "dnse") -> None:
    row = db.scalar(select(IngestWatermark).where(IngestWatermark.job == job, IngestWatermark.source == source))
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    if row is None:
        row = IngestWatermark(source=source, job=job, as_of=now, status=status, message=message)
        db.add(row)
    else:
        row.as_of = now
        row.status = status
        row.message = message
    db.commit()


def upsert_instrument(db: Session, inst: Instrument) -> None:
    row = db.get(Symbol, inst.ticker)
    if row is None:
        row = next((obj for obj in db.new if isinstance(obj, Symbol) and obj.ticker == inst.ticker), None)
    if row is None:
        db.add(
            Symbol(
                ticker=inst.ticker,
                name=inst.name,
                board=inst.board,
                type=inst.type,
                listed=inst.listed,
            )
        )
        return
    row.name = inst.name
    row.board = inst.board
    row.type = inst.type
    row.listed = inst.listed


def previous_bar(db: Session, ticker: str, today: date) -> DailyBar | None:
    return db.scalar(
        select(DailyBar).where(DailyBar.ticker == ticker, DailyBar.date < today).order_by(DailyBar.date.desc())
    )


def apply_quote_candle(
    db: Session,
    ticker: str,
    last: int,
    today: date,
    volume: int | None = None,
    *,
    open_: int | None = None,
    high: int | None = None,
    low: int | None = None,
) -> None:
    """Write today's session candle. A DNSE bar for today is left as stored."""
    if last <= 0:
        return
    row = db.scalar(select(DailyBar).where(DailyBar.ticker == ticker, DailyBar.date == today))
    if row is not None and row.source == "dnse":
        return
    open_price = open_ if open_ is not None and open_ > 0 else last
    high_price = max(high or last, last, open_price)
    low_price = min(low or last, last, open_price)
    if row is None:
        prev = previous_bar(db, ticker, today)
        db.add(
            DailyBar(
                ticker=ticker,
                date=today,
                open=open_price if open_ is not None and open_ > 0 else (prev.close if prev is not None else last),
                high=high_price,
                low=low_price,
                close=last,
                volume=volume or 0,
                value=0,
                source="quote",
            )
        )
        return
    if open_ is not None and open_ > 0:
        row.open = open_
    row.high = max(row.high, high_price)
    row.low = min(row.low, low_price)
    row.close = last
    if volume is not None:
        row.volume = volume


def quote_targets(db: Session) -> list[Symbol]:
    """VN-Index and VN30, then pinned names, then every other quoteable symbol."""
    symbols = list(db.scalars(select(Symbol).order_by(Symbol.ticker)).all())
    by_ticker = {row.ticker: row for row in symbols}
    pinned = [
        row.ticker
        for row in db.scalars(select(WatchlistItem).order_by(WatchlistItem.position, WatchlistItem.ticker)).all()
    ]
    ordered: list[str] = []
    seen: set[str] = set()

    def add(ticker: str) -> None:
        if ticker in seen:
            return
        row = by_ticker.get(ticker)
        if row is None or row.type in SKIP_TYPES or row.board in SKIP_BOARDS:
            return
        seen.add(ticker)
        ordered.append(ticker)

    for ticker in (*QUOTE_FIRST, *pinned):
        add(ticker)
    for row in symbols:
        add(row.ticker)
    return [by_ticker[ticker] for ticker in ordered]


def _index_bar(client: DnseClient, ticker: str, day: date) -> OhlcvBar | None:
    start = datetime(day.year, day.month, day.day, tzinfo=ICT)
    end = start + timedelta(days=1) - timedelta(seconds=1)
    bars = client.ohlc(ticker, int(start.timestamp()), int(end.timestamp()), market_type="index")
    matched = [bar for bar in bars if bar.date == day]
    return matched[-1] if matched else None


def _offline(exc: BaseException) -> bool:
    text = f"{type(exc).__name__}: {exc}".lower()
    return any(marker in text for marker in _OFFLINE_MARKERS)


def _index_bar_with_retry(
    client: DnseClient,
    ticker: str,
    day: date,
    *,
    attempts: int,
    wait_s: float,
) -> OhlcvBar:
    """Retry a missing or failed index bar. A name-resolution failure is raised at once."""
    last_exc: Exception | None = None
    for attempt in range(attempts):
        try:
            bar = _index_bar(client, ticker, day)
        except Exception as exc:
            if _offline(exc):
                raise
            last_exc = exc
            bar = None
        if bar is not None and bar.close > 0:
            return bar
        if attempt + 1 < attempts and wait_s > 0:
            time.sleep(wait_s)
    if last_exc is not None:
        raise last_exc
    raise RuntimeError(f"{ticker} no bar for {day.isoformat()}")


def _save_snapshot(
    db: Session,
    ticker: str,
    last: int,
    ref: int | None,
    ceiling: int | None,
    floor: int | None,
) -> None:
    row = db.get(QuoteSnapshot, ticker)
    if row is None:
        db.add(
            QuoteSnapshot(
                ticker=ticker,
                last=last,
                ref=ref,
                ceiling=ceiling,
                floor=floor,
                time=datetime.now(timezone.utc).replace(tzinfo=None),
                source="dnse",
            )
        )
        return
    row.last = last
    row.ref = ref
    row.ceiling = ceiling
    row.floor = floor
    row.time = datetime.now(timezone.utc).replace(tzinfo=None)


def _save_last(db: Session, ticker: str, last: int) -> None:
    row = db.get(QuoteSnapshot, ticker)
    if row is None:
        db.add(
            QuoteSnapshot(
                ticker=ticker,
                last=last,
                ref=None,
                ceiling=None,
                floor=None,
                time=datetime.now(timezone.utc).replace(tzinfo=None),
                source="dnse",
            )
        )
        return
    row.last = last
    row.time = datetime.now(timezone.utc).replace(tzinfo=None)


def ingest_watchlist_quotes(
    db: Session,
    settings: Settings,
    client: DnseClient | None = None,
    *,
    force: bool = False,
    retry_wait_s: float = RETRY_WAIT_S,
) -> None:
    if client is None:
        client = DnseClient(settings)
    if not client.configured():
        write_watermark(db, "quotes", "unconfigured", "DNSE keys missing")
        return
    now = datetime.now(ICT)
    in_session = 9 <= now.hour < 15 or (now.hour == 15 and now.minute == 0)
    if not force and (now.weekday() >= 5 or not in_session):
        write_watermark(db, "quotes", "ok", "outside session")
        return
    try:
        targets = quote_targets(db)
    except Exception as exc:
        message = f"{type(exc).__name__}: {exc}"
        report(log, "quote poll failed error=%s", message)
        db.rollback()
        write_watermark(db, "quotes", "error", message[:500])
        return
    today = now.date()

    def apply_one(sym: Symbol, *, index_attempts: int) -> None:
        if sym.type == "index":
            bar = _index_bar_with_retry(
                client,
                sym.ticker,
                today,
                attempts=index_attempts,
                wait_s=retry_wait_s,
            )
            _save_snapshot(db, sym.ticker, bar.close, None, None, None)
            apply_quote_candle(
                db,
                sym.ticker,
                bar.close,
                today,
                volume=bar.volume,
                open_=bar.open,
                high=bar.high,
                low=bar.low,
            )
        else:
            quote = client.latest_quote(sym.ticker, board_id=sym.board or None)
            traded_today = quote.time is not None and quote.time.date() == today and quote.last > 0
            if traded_today:
                last = quote.last
                volume = quote.volume if quote.volume is not None else 0
                open_, high, low = quote.open, quote.high, quote.low
            else:
                prev = previous_bar(db, sym.ticker, today)
                if prev is None or prev.close <= 0:
                    return
                last = prev.close
                volume = 0
                open_ = high = low = prev.close
            _save_last(db, sym.ticker, last)
            apply_quote_candle(db, sym.ticker, last, today, volume=volume, open_=open_, high=high, low=low)
        db.commit()

    failed: list[tuple[Symbol, str]] = []
    stopped = ""
    for sym in targets:
        try:
            apply_one(sym, index_attempts=INDEX_ATTEMPTS if sym.type == "index" else 1)
        except Exception as exc:
            message = f"{type(exc).__name__}: {exc}"
            report(log, "quote poll ticker=%s outcome=error error=%s", sym.ticker, message)
            db.rollback()
            failed.append((sym, message))
            if _offline(exc):
                stopped = "host could not be resolved"
                break
    if not stopped:
        still_failed: list[tuple[Symbol, str]] = []
        for sym, _message in failed:
            try:
                apply_one(sym, index_attempts=1)
            except Exception as exc:
                message = f"{type(exc).__name__}: {exc}"
                report(log, "quote poll retry ticker=%s outcome=error error=%s", sym.ticker, message)
                db.rollback()
                still_failed.append((sym, message))
                if _offline(exc):
                    stopped = "host could not be resolved"
                    break
        failed = still_failed
    notes = [f"{sym.ticker} {message}" for sym, message in failed]
    if stopped:
        notes.append(stopped)
    write_watermark(db, "quotes", "ok", "; ".join(notes)[:500])

from datetime import date, datetime

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    Index,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class Symbol(Base):
    __tablename__ = "symbol"

    ticker: Mapped[str] = mapped_column(String(32), primary_key=True)
    name: Mapped[str] = mapped_column(String(255), default="")
    board: Mapped[str] = mapped_column(String(16), default="")
    type: Mapped[str] = mapped_column(String(16), default="stock")
    listed: Mapped[bool] = mapped_column(Boolean, default=True)


class DailyBar(Base):
    __tablename__ = "daily_bar"
    __table_args__ = (UniqueConstraint("ticker", "date", name="uq_daily_bar_ticker_date"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    ticker: Mapped[str] = mapped_column(String(32), index=True)
    date: Mapped[date] = mapped_column(Date)
    open: Mapped[int] = mapped_column(BigInteger)
    high: Mapped[int] = mapped_column(BigInteger)
    low: Mapped[int] = mapped_column(BigInteger)
    close: Mapped[int] = mapped_column(BigInteger)
    volume: Mapped[int] = mapped_column(BigInteger, default=0)
    value: Mapped[int] = mapped_column(BigInteger, default=0)
    source: Mapped[str] = mapped_column(String(16), default="dnse")


class QuoteSnapshot(Base):
    __tablename__ = "quote_snapshot"

    ticker: Mapped[str] = mapped_column(String(32), primary_key=True)
    last: Mapped[int] = mapped_column(BigInteger)
    ref: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    ceiling: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    floor: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    time: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    source: Mapped[str] = mapped_column(String(16), default="dnse")


class WatchlistItem(Base):
    __tablename__ = "watchlist_item"

    ticker: Mapped[str] = mapped_column(String(32), primary_key=True)
    position: Mapped[int] = mapped_column(Integer, default=0)


class Drawing(Base):
    __tablename__ = "drawing"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    ticker: Mapped[str] = mapped_column(String(32), index=True)
    tool: Mapped[str] = mapped_column(String(32))
    points: Mapped[list] = mapped_column(JSON, default=list)
    style: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class ChartNote(Base):
    __tablename__ = "chart_note"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    ticker: Mapped[str] = mapped_column(String(32), index=True)
    date: Mapped[date] = mapped_column(Date)
    price: Mapped[int] = mapped_column(BigInteger)
    text: Mapped[str] = mapped_column(Text, default="")


class PageNote(Base):
    __tablename__ = "page_note"

    ticker: Mapped[str] = mapped_column(String(32), primary_key=True)
    body: Mapped[str] = mapped_column(Text, default="")
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class PageNoteRevision(Base):
    __tablename__ = "page_note_revision"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    ticker: Mapped[str] = mapped_column(String(32), index=True)
    body: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class PriceAlert(Base):
    __tablename__ = "price_alert"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    ticker: Mapped[str] = mapped_column(String(32), index=True)
    op: Mapped[str] = mapped_column(String(8))
    price: Mapped[int] = mapped_column(BigInteger)
    mode: Mapped[str] = mapped_column(String(8), default="once")
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    last_fired_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class AlertDelivery(Base):
    __tablename__ = "alert_delivery"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    alert_id: Mapped[int] = mapped_column(ForeignKey("price_alert.id"))
    sent_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    telegram_ok: Mapped[bool] = mapped_column(Boolean, default=False)
    payload: Mapped[str] = mapped_column(Text, default="")


class IngestWatermark(Base):
    __tablename__ = "ingest_watermark"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    source: Mapped[str] = mapped_column(String(32))
    job: Mapped[str] = mapped_column(String(32))
    as_of: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    status: Mapped[str] = mapped_column(String(16), default="ok")
    message: Mapped[str] = mapped_column(Text, default="")


class CompanyCache(Base):
    __tablename__ = "company_cache"

    ticker: Mapped[str] = mapped_column(String(32), primary_key=True)
    payload: Mapped[dict] = mapped_column(JSON)
    fetched_at: Mapped[datetime] = mapped_column(DateTime)


class PatternDef(Base):
    __tablename__ = "pattern_def"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(255))
    kind: Mapped[str] = mapped_column(String(16), default="lookalike")
    spec: Mapped[dict] = mapped_column(JSON)
    schedule: Mapped[str] = mapped_column(String(16), default="daily")
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)


class ScanRun(Base):
    __tablename__ = "scan_run"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    pattern_id: Mapped[int] = mapped_column(ForeignKey("pattern_def.id"), index=True)
    started_at: Mapped[datetime] = mapped_column(DateTime)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    status: Mapped[str] = mapped_column(String(16))
    eligible_count: Mapped[int] = mapped_column(Integer, default=0)
    compared_count: Mapped[int] = mapped_column(Integer, default=0)
    as_of: Mapped[date] = mapped_column(Date)
    reference_compared: Mapped[bool] = mapped_column(Boolean, default=False)
    request: Mapped[dict | None] = mapped_column(JSON, nullable=True)


class ScanHit(Base):
    __tablename__ = "scan_hit"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    run_id: Mapped[int] = mapped_column(ForeignKey("scan_run.id"), index=True)
    pattern_id: Mapped[int] = mapped_column(ForeignKey("pattern_def.id"), index=True)
    ticker: Mapped[str] = mapped_column(String(32))
    score: Mapped[float] = mapped_column(Float)
    window_start: Mapped[date] = mapped_column(Date)
    window_end: Mapped[date] = mapped_column(Date)
    swings: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    state: Mapped[str | None] = mapped_column(String(16), nullable=True)


class PatternHistoryRun(Base):
    """One-time walk of stored bars for pattern education examples. Separate from scan_run."""

    __tablename__ = "pattern_history_run"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    pattern: Mapped[str] = mapped_column(String(64), index=True)
    started_at: Mapped[datetime] = mapped_column(DateTime)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    status: Mapped[str] = mapped_column(String(16))
    hit_count: Mapped[int] = mapped_column(Integer, default=0)


class PatternHistoryHit(Base):
    """A past named-pattern match kept for the education page. Not a live scan hit."""

    __tablename__ = "pattern_history_hit"
    __table_args__ = (
        UniqueConstraint("pattern", "ticker", "shape_key", name="uq_pattern_history_shape"),
        Index("ix_pattern_history_hit_picked", "pattern", "is_picked"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    run_id: Mapped[int] = mapped_column(ForeignKey("pattern_history_run.id"), index=True)
    pattern: Mapped[str] = mapped_column(String(64), index=True)
    ticker: Mapped[str] = mapped_column(String(32), index=True)
    score: Mapped[float] = mapped_column(Float)
    state: Mapped[str] = mapped_column(String(16))
    window_start: Mapped[date] = mapped_column(Date)
    window_end: Mapped[date] = mapped_column(Date)
    swings: Mapped[dict] = mapped_column(JSON)
    shape_key: Mapped[str] = mapped_column(String(255))
    volume_avg: Mapped[float | None] = mapped_column(Float, nullable=True)
    sessions_after: Mapped[int] = mapped_column(Integer, default=0)
    is_picked: Mapped[bool] = mapped_column(Boolean, default=False)


class PatternVideo(Base):
    """One chosen YouTube lesson per pattern. Filled once, then read by the education page."""

    __tablename__ = "pattern_video"

    pattern: Mapped[str] = mapped_column(String(64), primary_key=True)
    video_id: Mapped[str] = mapped_column(String(32))
    title: Mapped[str] = mapped_column(String(255))
    channel: Mapped[str] = mapped_column(String(128), default="")


class BarSync(Base):
    __tablename__ = "bar_sync"

    ticker: Mapped[str] = mapped_column(String(32), primary_key=True)
    oldest_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    newest_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    history_floor: Mapped[date | None] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(String(16), default="pending")
    last_error: Mapped[str] = mapped_column(String(512), default="")
    updated_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class PaperAccount(Base):
    __tablename__ = "paper_account"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    cash: Mapped[int] = mapped_column(BigInteger)
    starting_cash: Mapped[int] = mapped_column(BigInteger)


class PaperPosition(Base):
    __tablename__ = "paper_position"

    ticker: Mapped[str] = mapped_column(String(32), primary_key=True)
    quantity: Mapped[int] = mapped_column(Integer)
    cost_basis: Mapped[int] = mapped_column(BigInteger)


class PaperFill(Base):
    __tablename__ = "paper_fill"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    ticker: Mapped[str] = mapped_column(String(32), index=True)
    side: Mapped[str] = mapped_column(String(8))
    quantity: Mapped[int] = mapped_column(Integer)
    price: Mapped[int] = mapped_column(BigInteger)
    realized_pnl: Mapped[int] = mapped_column(BigInteger, default=0)
    cash_after: Mapped[int] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

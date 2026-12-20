from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    status: str
    as_of: datetime | None = None
    watermarks: list[dict[str, Any]] = Field(default_factory=list)
    dnse_configured: bool
    telegram_configured: bool
    vnstock_configured: bool


class SymbolRow(BaseModel):
    ticker: str
    name: str
    board: str
    type: str
    listed: bool
    last: int | None = None
    change: float | None = None
    volume: int | None = None
    industry: str | None = None
    market_cap: float | None = None
    watchlist: bool = False


class SymbolPage(BaseModel):
    items: list[SymbolRow]
    total: int
    limit: int
    offset: int


class BarOut(BaseModel):
    date: date
    open: int
    high: int
    low: int
    close: int
    volume: int
    value: int = 0


class QuoteOut(BaseModel):
    ticker: str
    last: int
    ref: int | None = None
    ceiling: int | None = None
    floor: int | None = None
    time: datetime | None = None


class DrawingIn(BaseModel):
    tool: str
    points: list[dict[str, Any]]
    style: dict[str, Any] = Field(default_factory=dict)


class ChartNoteIn(BaseModel):
    date: date
    price: int
    text: str = ""


class PageNoteIn(BaseModel):
    body: str


class AlertIn(BaseModel):
    ticker: str
    op: Literal["gte", "lte"]
    price: int
    mode: Literal["once", "repeat"] = "once"
    enabled: bool = True


class AlertOut(BaseModel):
    id: int
    ticker: str
    op: str
    price: int
    mode: str
    enabled: bool
    last_fired_at: datetime | None = None


class PatternIn(BaseModel):
    name: str
    kind: Literal["lookalike", "named"] = "lookalike"
    reference: str = ""
    min_score: float = 0.85
    top_k: int = 20
    pattern: str = ""
    enabled: bool = True


class PatternOut(BaseModel):
    id: int
    name: str
    kind: str
    schedule: str
    enabled: bool
    spec: dict[str, Any]


class HitOut(BaseModel):
    ticker: str
    name: str
    score: float
    window_start: date
    window_end: date
    state: str | None = None
    swings: dict[str, Any] | None = None
    pattern: str | None = None
    run_id: int | None = None
    scanned_at: datetime | None = None
    sessions_behind: int | None = None
    last: int | None = None
    change: float | None = None
    volume: int | None = None
    volume_avg: float | None = None
    industry: str | None = None
    market_cap: float | None = None
    watchlist: bool = False


class ScanFaultOut(BaseModel):
    ticker: str
    pattern: str
    error: str


class HitsOut(BaseModel):
    pattern_id: int
    name: str
    kind: str = "lookalike"
    pattern: str | None = None
    reference: str = ""
    as_of: date | None = None
    reference_compared: bool | None = None
    run_id: int | None = None
    status: str | None = None
    hits: list[HitOut] = Field(default_factory=list)


class NamedMatchOut(BaseModel):
    pattern: str
    state: str
    score: float
    window_start: date
    window_end: date
    swings: dict[str, Any]
    run_id: int | None = None
    scanned_at: datetime | None = None
    sessions_behind: int | None = None


class NamedCheckOut(BaseModel):
    ticker: str
    as_of: date | None = None
    patterns: list[str] = Field(default_factory=list)
    matches: list[NamedMatchOut] = Field(default_factory=list)
    errors: list[ScanFaultOut] = Field(default_factory=list)


class CatalogItem(BaseModel):
    id: str
    label: str


class NamedTickerIn(BaseModel):
    patterns: list[str] = Field(default_factory=list)


class NamedMarketIn(BaseModel):
    patterns: list[str] = Field(default_factory=list)
    scope: Literal["all", "subset"] = "all"
    tickers: list[str] = Field(default_factory=list)


class MarketIndexOut(BaseModel):
    close: float | None = None
    change: float | None = None
    change_pct: float | None = None
    closes: list[float] = Field(default_factory=list)


class MarketDayOut(BaseModel):
    date: date
    up: int
    down: int
    flat: int
    value: int


class MarketIndustryOut(BaseModel):
    name: str
    volume: float


class MarketSummaryOut(BaseModel):
    sessions: int
    as_of: date | None = None
    index: MarketIndexOut
    vn30: MarketIndexOut = Field(default_factory=MarketIndexOut)
    days: list[MarketDayOut] = Field(default_factory=list)
    industry_sessions: int = 0
    industries: list[MarketIndustryOut] = Field(default_factory=list)


class NamedMarketOut(BaseModel):
    as_of: date | None = None
    patterns: list[str] = Field(default_factory=list)
    scope: Literal["all", "subset"] = "all"
    tickers: list[str] = Field(default_factory=list)
    hits: list[HitOut] = Field(default_factory=list)
    run_id: int | None = None
    status: str | None = None
    error: str | None = None
    errors: list[ScanFaultOut] = Field(default_factory=list)


class PaperOrderIn(BaseModel):
    side: Literal["buy", "sell"]
    ticker: str
    quantity: int = Field(ge=1)


class PaperPositionOut(BaseModel):
    ticker: str
    name: str
    quantity: int
    avg_cost: int
    last: int
    market_value: int
    unrealized_pnl: int
    change_pct: float | None = None


class PaperFillOut(BaseModel):
    id: int
    ticker: str
    side: str
    quantity: int
    price: int
    realized_pnl: int
    created_at: datetime


class PatternVideoOut(BaseModel):
    video_id: str
    title: str
    channel: str = ""


class PatternExampleOut(BaseModel):
    ticker: str
    name: str
    score: float
    state: str
    window_start: date
    window_end: date
    swings: dict[str, Any]
    volume_avg: float | None = None
    chart_from: date
    chart_to: date


class PatternLessonOut(BaseModel):
    pattern: str
    examples: list[PatternExampleOut] = Field(default_factory=list)
    video: PatternVideoOut | None = None


class PaperAccountOut(BaseModel):
    starting_cash: int
    cash: int
    equity: int
    market_value: int
    realized_pnl: int
    unrealized_pnl: int
    total_pnl: int
    positions: list[PaperPositionOut] = Field(default_factory=list)
    fills: list[PaperFillOut] = Field(default_factory=list)

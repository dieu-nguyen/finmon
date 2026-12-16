from contextlib import asynccontextmanager
from threading import Event, Thread

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.db import SessionLocal
from app.jobs.evaluate_alerts import evaluate_alerts
from app.jobs.ingest import ingest_watchlist_quotes
from app.jobs.quote_clock import run_quote_clock
from app.log import get_logger, report
from app.routers import alerts, annotations, bars, company, market, meta, paper, patterns, symbols, watchlist

log = get_logger("finmon.quotes")


def _run_quotes() -> None:
    settings = get_settings()
    db = SessionLocal()
    try:
        try:
            ingest_watchlist_quotes(db, settings)
        except Exception as exc:
            report(log, "quote poll crashed error=%s: %s", type(exc).__name__, exc)
        try:
            evaluate_alerts(db, settings)
        except Exception as exc:
            report(log, "alert evaluation crashed error=%s: %s", type(exc).__name__, exc)
    finally:
        db.close()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    import os

    stop_quotes = Event()
    worker = None
    if os.environ.get("FINMON_TESTING") != "1":
        worker = Thread(target=run_quote_clock, args=(stop_quotes, _run_quotes), name="quote-clock", daemon=True)
        worker.start()
    yield
    stop_quotes.set()
    if worker is not None:
        worker.join(timeout=2)


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="finmon", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[settings.frontend_origin, "http://127.0.0.1:5173"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.include_router(meta.router)
    app.include_router(market.router)
    app.include_router(symbols.router)
    app.include_router(bars.router)
    app.include_router(watchlist.router)
    app.include_router(annotations.router)
    app.include_router(alerts.router)
    app.include_router(company.router)
    app.include_router(patterns.router)
    app.include_router(paper.router)
    return app


app = create_app()

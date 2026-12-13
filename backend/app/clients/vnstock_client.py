from __future__ import annotations

import contextlib
import io
import logging
import threading
from concurrent.futures import Future, ThreadPoolExecutor
from datetime import datetime, timezone
from typing import Any

from app.config import Settings
from app.log import get_logger, warn

log = get_logger("finmon.vnstock")

_EXECUTOR = ThreadPoolExecutor(max_workers=8, thread_name_prefix="company-vnstock")
_setup_lock = threading.Lock()
_setup_done = False

_EMPTY: dict[str, Any] = {
    "profile": {},
    "income": [],
    "balance": [],
    "cashflow": [],
    "ratio": {},
}


class CompanyLoad:
    """One ticker's company parts, already running together."""

    def __init__(self, futures: dict[str, Future[Any]]) -> None:
        self._futures = futures
        self.store_lock = threading.Lock()
        self.stored = False
        self._payload: dict[str, Any] | None = None
        self._build_lock = threading.Lock()

    def ready(self) -> bool:
        return all(item.done() for item in self._futures.values())

    def _part(self, name: str) -> Any:
        try:
            value = self._futures[name].result()
        except Exception as exc:
            warn(log, "vnstock ticker=- part=%s error=%s", name, type(exc).__name__)
            return _EMPTY[name]
        if value is None:
            return _EMPTY[name]
        return value

    def profile(self) -> Any:
        if "profile" not in self._futures:
            return {}
        return self._part("profile")

    def statements(self) -> dict[str, Any]:
        return {
            "income": self._part("income"),
            "balance": self._part("balance"),
            "cashflow": self._part("cashflow"),
        }

    def ratios(self) -> Any:
        return self._part("ratio")

    def payload(self, ticker: str) -> dict[str, Any]:
        with self._build_lock:
            if self._payload is None:
                self._payload = {
                    "ticker": ticker,
                    "profile": self.profile(),
                    "statements": self.statements(),
                    "ratios": self.ratios(),
                    "fetched_at": datetime.now(timezone.utc).isoformat(),
                }
            return self._payload


@contextlib.contextmanager
def _quiet_vendor():
    """vnstock and vnai print response bodies. Keep those off the console."""
    names = ("vnstock", "vnai", "vnstock3")
    saved: list[tuple[logging.Logger, int, bool]] = []
    for name in names:
        vendor = logging.getLogger(name)
        saved.append((vendor, vendor.level, vendor.disabled))
        vendor.disabled = True
        vendor.setLevel(logging.CRITICAL)
    sink = io.StringIO()
    try:
        with contextlib.redirect_stdout(sink), contextlib.redirect_stderr(sink):
            yield
    finally:
        for vendor, level, disabled in saved:
            vendor.setLevel(level)
            vendor.disabled = disabled


class VnstockClient:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    def configured(self) -> bool:
        return True

    def _ensure_vnstock(self) -> Any:
        global _setup_done
        try:
            with _quiet_vendor():
                from vnstock import Vnstock  # type: ignore
        except Exception as exc:  # pragma: no cover
            log.warning("vnstock ticker=- part=import error=%s", type(exc).__name__)
            raise RuntimeError("vnstock unavailable") from exc

        if self._settings.vnstock_api_key:
            with _setup_lock:
                if not _setup_done:
                    try:
                        with _quiet_vendor():
                            import vnai

                            vnai.setup_api_key(self._settings.vnstock_api_key)
                    except Exception as exc:
                        log.warning("vnstock ticker=- part=setup error=%s", type(exc).__name__)
                    _setup_done = True
        return Vnstock

    def _stock(self, ticker: str, vnstock_cls: Any) -> Any:
        return vnstock_cls().stock(symbol=ticker, source="VCI")

    def _read(self, ticker: str, part: str, empty: Any, load) -> Any:
        try:
            with _quiet_vendor():
                value = load()
        except Exception as exc:
            log.warning("vnstock ticker=%s part=%s error=%s", ticker, part, type(exc).__name__)
            return empty
        log.info("vnstock ticker=%s part=%s ok", ticker, part)
        return empty if value is None else value

    def _profile(self, ticker: str, vnstock_cls: Any) -> Any:
        return self._read(
            ticker,
            "profile",
            {},
            lambda: self._stock(ticker, vnstock_cls).company.overview().to_dict(orient="records"),
        )

    def _income(self, ticker: str, vnstock_cls: Any) -> Any:
        return self._read(
            ticker,
            "income",
            [],
            lambda: self._stock(ticker, vnstock_cls).finance.income_statement(period="year").to_dict(orient="records"),
        )

    def _balance(self, ticker: str, vnstock_cls: Any) -> Any:
        return self._read(
            ticker,
            "balance",
            [],
            lambda: self._stock(ticker, vnstock_cls).finance.balance_sheet(period="year").to_dict(orient="records"),
        )

    def _cashflow(self, ticker: str, vnstock_cls: Any) -> Any:
        return self._read(
            ticker,
            "cashflow",
            [],
            lambda: self._stock(ticker, vnstock_cls).finance.cash_flow(period="year").to_dict(orient="records"),
        )

    def _ratio(self, ticker: str, vnstock_cls: Any) -> Any:
        return self._read(
            ticker,
            "ratio",
            {},
            lambda: self._stock(ticker, vnstock_cls).finance.ratio(period="year").to_dict(orient="records"),
        )

    def overview(self, ticker: str) -> Any:
        vnstock_cls = self._ensure_vnstock()
        return self._profile(ticker, vnstock_cls)

    def start(self, ticker: str) -> CompanyLoad:
        vnstock_cls = self._ensure_vnstock()
        futures = {
            "profile": _EXECUTOR.submit(self._profile, ticker, vnstock_cls),
            "income": _EXECUTOR.submit(self._income, ticker, vnstock_cls),
            "balance": _EXECUTOR.submit(self._balance, ticker, vnstock_cls),
            "cashflow": _EXECUTOR.submit(self._cashflow, ticker, vnstock_cls),
            "ratio": _EXECUTOR.submit(self._ratio, ticker, vnstock_cls),
        }
        return CompanyLoad(futures)

    def start_statements(self, ticker: str) -> CompanyLoad:
        vnstock_cls = self._ensure_vnstock()
        futures = {
            "income": _EXECUTOR.submit(self._income, ticker, vnstock_cls),
            "balance": _EXECUTOR.submit(self._balance, ticker, vnstock_cls),
            "cashflow": _EXECUTOR.submit(self._cashflow, ticker, vnstock_cls),
            "ratio": _EXECUTOR.submit(self._ratio, ticker, vnstock_cls),
        }
        return CompanyLoad(futures)

    def fetch(self, ticker: str) -> dict[str, Any]:
        return self.start(ticker).payload(ticker)

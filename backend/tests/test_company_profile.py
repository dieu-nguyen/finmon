from datetime import datetime, timedelta, timezone

from sqlalchemy import select, text
from sqlalchemy.orm import sessionmaker

from app.config import Settings
from app.jobs.company_profile import EXIT_FATAL, EXIT_INTERRUPT, EXIT_LOCK, run_follow, run_once
from app.models import CompanyCache, IngestWatermark, Symbol

NOW = datetime(2026, 12, 13, 12, 0, tzinfo=timezone.utc)


def _naive(at: datetime) -> datetime:
    return at.astimezone(timezone.utc).replace(tzinfo=None)


def _symbol(ticker: str, board: str = "HOSE", kind: str = "stock") -> Symbol:
    return Symbol(ticker=ticker, name=ticker, board=board, type=kind, listed=True)


def _cache(ticker: str, *, profile_at: datetime | None, statements: dict | None, column_at: datetime) -> CompanyCache:
    payload: dict = {"ticker": ticker, "profile": [{"sector": "Banks", "organ_name": ticker}]}
    if profile_at is not None:
        payload["profile_at"] = profile_at.isoformat()
    if statements is not None:
        payload["statements"] = statements
        payload["statements_at"] = column_at.isoformat()
        payload["ratios"] = [{"pe_ratio": 1}]
    return CompanyCache(ticker=ticker, payload=payload, fetched_at=_naive(column_at))


class Overviews:
    def __init__(self, fail=None, empty=None):
        self.calls: list[str] = []
        self.fail = set(fail or [])
        self.empty = set(empty or [])

    def overview(self, ticker: str):
        self.calls.append(ticker)
        if ticker in self.fail:
            raise RuntimeError("down")
        if ticker in self.empty:
            return []
        return [{"sector": "Banks", "symbol": ticker}]


def test_startup_refreshes_missing_and_week_old_profiles_only(db):
    statements = {"income": [{"item_id": "net_sales", "2024": 7}], "balance": [], "cashflow": []}
    db.add_all(
        [
            _symbol("MMM"),
            _symbol("AAA"),
            _symbol("BBB"),
            _symbol("CCC"),
            _symbol("EEE", kind="etf"),
            _symbol("FFF"),
            _symbol("DDD", board="HNX"),
            _cache(ticker="BBB", profile_at=NOW - timedelta(days=8), statements=statements, column_at=NOW - timedelta(days=8)),
            _cache(ticker="CCC", profile_at=NOW - timedelta(days=1), statements=statements, column_at=NOW - timedelta(days=1)),
            _cache(ticker="EEE", profile_at=None, statements=statements, column_at=NOW - timedelta(days=2)),
            _cache(ticker="FFF", profile_at=None, statements=statements, column_at=NOW - timedelta(days=10)),
        ]
    )
    db.commit()
    eee = db.get(CompanyCache, "EEE")
    eee.payload = {
        "ticker": "EEE",
        "profile": [{"sector": "Funds"}],
        "fetched_at": (NOW - timedelta(days=2)).isoformat(),
        "statements": statements,
        "ratios": [],
    }
    fff = db.get(CompanyCache, "FFF")
    fff.payload = {
        "ticker": "FFF",
        "profile": [{"sector": "Banks"}],
        "statements": statements,
        "ratios": [{"pe_ratio": 4}],
    }
    db.commit()

    def fail_sleep(_seconds):
        raise AssertionError("catalog wait")

    source = Overviews()
    assert run_once(db, Settings(), source, now=NOW, sleep_fn=fail_sleep, catalog_wait_s=90, gap_s=0) == 0
    assert source.calls == ["AAA", "MMM", "BBB", "FFF"]

    aaa = db.get(CompanyCache, "AAA")
    db.refresh(aaa)
    assert aaa.payload["profile"][0]["symbol"] == "AAA"
    assert "statements" not in aaa.payload

    bbb = db.get(CompanyCache, "BBB")
    db.refresh(bbb)
    assert bbb.payload["profile"][0]["symbol"] == "BBB"
    assert bbb.payload["statements"]["income"][0]["2024"] == 7
    assert bbb.payload["statements_at"] == (NOW - timedelta(days=8)).isoformat()

    ccc = db.get(CompanyCache, "CCC")
    db.refresh(ccc)
    assert ccc.payload["profile_at"] == (NOW - timedelta(days=1)).isoformat()
    assert "symbol" not in ccc.payload["profile"][0]

    eee = db.get(CompanyCache, "EEE")
    db.refresh(eee)
    assert eee.payload["profile"][0]["sector"] == "Funds"

    fff = db.get(CompanyCache, "FFF")
    db.refresh(fff)
    assert fff.payload["profile"][0]["symbol"] == "FFF"
    assert fff.payload["statements"]["income"][0]["2024"] == 7
    assert fff.payload["ratios"][0]["pe_ratio"] == 4

    mark = db.scalar(select(IngestWatermark).where(IngestWatermark.job == "company_profile"))
    assert mark.source == "vnstock"
    assert mark.status == "ok"
    assert mark.message == "refreshed=4 skipped=2 error=0"
    assert db.get(CompanyCache, "DDD") is None


def test_empty_overview_keeps_the_stored_profile(db):
    db.add(_symbol("VCB"))
    db.add(_cache(ticker="VCB", profile_at=NOW - timedelta(days=9), statements=None, column_at=NOW - timedelta(days=9)))
    db.commit()
    source = Overviews(empty={"VCB"})
    assert run_once(db, Settings(), source, now=NOW, catalog_wait_s=0, gap_s=0) == 0
    row = db.get(CompanyCache, "VCB")
    db.refresh(row)
    assert row.payload["profile"][0]["organ_name"] == "VCB"
    assert row.payload["profile_at"] == (NOW - timedelta(days=9)).isoformat()
    mark = db.scalar(select(IngestWatermark).where(IngestWatermark.source == "vnstock"))
    assert mark.status == "error"
    assert "error=1" in mark.message


def test_one_overview_error_continues(db):
    db.add_all([_symbol("AAA"), _symbol("BBB")])
    db.commit()
    source = Overviews(fail={"AAA"})
    assert run_once(db, Settings(), source, now=NOW, catalog_wait_s=0, gap_s=0) == 0
    assert source.calls == ["AAA", "BBB"]
    assert db.get(CompanyCache, "AAA") is None
    row = db.get(CompanyCache, "BBB")
    db.refresh(row)
    assert row.payload["profile"][0]["symbol"] == "BBB"


def test_empty_catalog_waits_for_the_symbol_upsert(db, engine):
    source = Overviews()
    inserted = {"done": False}
    Session = sessionmaker(bind=engine)

    def sleep(_seconds):
        if inserted["done"]:
            return
        inserted["done"] = True
        session = Session()
        session.add(_symbol("VCB"))
        session.commit()
        session.close()

    assert run_once(db, Settings(), source, now=NOW, sleep_fn=sleep, catalog_wait_s=2, gap_s=0) == 0
    assert source.calls == ["VCB"]


def test_second_profile_pass_exits_while_lock_is_held(db, engine):
    other = engine.connect()
    other.execute(text("SELECT GET_LOCK('finmon_company_profile', 0)"))
    other.commit()
    try:
        assert run_once(db, Settings(), now=NOW, catalog_wait_s=0) == EXIT_LOCK
    finally:
        other.execute(text("SELECT RELEASE_LOCK('finmon_company_profile')"))
        other.close()


def test_missing_vnstock_is_fatal(db, monkeypatch):
    def boom(self):
        raise RuntimeError("vnstock unavailable")

    monkeypatch.setattr("app.jobs.company_profile.VnstockClient._ensure_vnstock", boom)
    assert run_once(db, Settings(), now=NOW, catalog_wait_s=0) == EXIT_FATAL
    mark = db.scalar(select(IngestWatermark).where(IngestWatermark.job == "company_profile"))
    assert mark.source == "vnstock"
    assert mark.status == "error"


def test_rate_limit_waits_and_retries_the_same_ticker(db):
    db.add(_symbol("VCB"))
    db.commit()
    clock = {"t": 0.0}

    class Once:
        def __init__(self):
            self.calls = 0

        def overview(self, ticker: str):
            self.calls += 1
            if self.calls == 1:
                raise SystemExit("Rate limit exceeded. Chờ 5 giây để tiếp tục. Process terminated.")
            return [{"sector": "Banks", "symbol": ticker}]

    def sleep(seconds):
        clock["t"] += seconds

    source = Once()
    assert run_once(db, Settings(), source, now=NOW, sleep_fn=sleep, catalog_wait_s=0, gap_s=0) == 0
    assert source.calls == 2
    assert clock["t"] == 5
    row = db.get(CompanyCache, "VCB")
    db.refresh(row)
    assert row.payload["profile"][0]["symbol"] == "VCB"


def test_startup_paces_under_the_community_cap(db, monkeypatch):
    monkeypatch.setattr("app.jobs.company_profile._calls_per_minute", lambda _settings: ("free", 45))
    db.add_all([_symbol("AAA"), _symbol("BBB")])
    db.commit()
    clock = {"t": 0.0}
    source = Overviews()

    def sleep(seconds):
        clock["t"] += seconds

    assert run_once(db, Settings(), source, now=NOW, sleep_fn=sleep, catalog_wait_s=0, gap_s=1) == 0
    assert source.calls == ["AAA", "BBB"]
    assert abs(clock["t"] - (60 / 45)) < 0.05


def test_follow_sleeps_a_week(monkeypatch):
    calls = []
    start = datetime(2026, 12, 13, 21, 0, tzinfo=timezone.utc)
    clock = {"now": start}

    def fake_run_once(*_args, **kwargs):
        calls.append(kwargs["now"])
        return 0

    monkeypatch.setattr("app.jobs.company_profile.run_once", fake_run_once)

    def now_fn():
        return clock["now"]

    def sleep_fn(seconds):
        clock["now"] = clock["now"] + timedelta(seconds=seconds)

    def stop_fn():
        return clock["now"] >= start + timedelta(days=7)

    class Dummy:
        def close(self):
            return None

    code = run_follow(lambda: Dummy(), Settings(), now_fn=now_fn, sleep_fn=sleep_fn, stop_fn=stop_fn, catalog_wait_s=0, gap_s=0)
    assert code == EXIT_INTERRUPT
    assert calls == [start]

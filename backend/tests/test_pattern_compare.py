from datetime import date, datetime, timedelta
from pathlib import Path

import httpx
import pytest
from sqlalchemy import event, select, text

from app.clients.dnse import DnseClient
from app.clients.telegram import TelegramSender
from app.config import Settings
from app.jobs.backfill import EXIT_FATAL, EXIT_LOCK, allows_official_bar, run_once
from app.jobs.pattern_scan import format_scan_message, load_windows, run_pattern_scan, wait_background_scans
from app.models import AlertDelivery, DailyBar, PatternDef, ScanHit, ScanRun, Symbol
from app.patterns import MethodResult, score_lookalike
from app.patterns.lookalike import _minmax, pearson
from app.patterns.windows import Window
from tests.test_backfill import Feed, ICT, _settings

ROOT = Path(__file__).resolve().parents[1]
AS_OF = date(2026, 9, 28)


def _symbol(ticker: str, *, typ: str = "stock", board: str = "HOSE", listed: bool = True, name: str | None = None) -> Symbol:
    return Symbol(ticker=ticker, name=name or ticker, board=board, type=typ, listed=listed)


def _bars(ticker: str, closes: list[float], *, as_of: date = AS_OF, newest_source: str = "dnse") -> list[DailyBar]:
    start = as_of - timedelta(days=len(closes) - 1)
    rows = []
    for i, close in enumerate(closes):
        day = start + timedelta(days=i)
        px = int(close)
        rows.append(
            DailyBar(
                ticker=ticker,
                date=day,
                open=px,
                high=px,
                low=px,
                close=px,
                volume=1,
                value=0,
                source=newest_source if day == as_of else "dnse",
            )
        )
    return rows


def _rising(n: int = 90) -> list[float]:
    return [float(i + 1) for i in range(n)]


def test_identical_series_score_about_one_and_reference_is_excluded():
    up = _rising()
    down = list(reversed(up))
    flat = [5.0] * 90
    start = date(2026, 1, 1)
    end = date(2026, 4, 1)

    def window(closes: list[float]) -> Window:
        return Window(closes=closes, window_start=start, window_end=end)

    result = score_lookalike(
        {"reference": "REF", "min_score": 0.85, "top_k": 20},
        {"REF": window(up), "TWIN": window(up), "REV": window(down), "FLAT": window(flat)},
    )
    tickers = [hit.ticker for hit in result.hits]
    assert "REF" not in tickers
    assert "FLAT" not in tickers
    assert "REV" not in tickers
    assert tickers == ["TWIN"]
    assert result.hits[0].score == pytest.approx(1.0)
    assert result.compared_count == 2
    assert pearson(_minmax(up), _minmax(down)) < 0.85


def test_flat_candidate_is_skipped():
    up = _rising()
    start = date(2026, 1, 1)
    end = date(2026, 4, 1)
    result = score_lookalike(
        {"reference": "REF", "min_score": 0.85, "top_k": 20},
        {
            "REF": Window(up, start, end),
            "FLAT": Window([8.0] * 90, start, end),
        },
    )
    assert result.hits == []
    assert result.compared_count == 0
    assert result.reference_compared is True


def test_universe_skips_bonds_indexes_and_quote_bars(db):
    up = _rising()
    db.add_all(
        [
            _symbol("ETF1", typ="etf"),
            _symbol("BOND1", typ="bond", board="HCX"),
            _symbol("VNINDEX", typ="index"),
            _symbol("QUOTED"),
            _symbol("SHORT"),
        ]
    )
    db.add_all(_bars("ETF1", up))
    db.add_all(_bars("BOND1", up))
    db.add_all(_bars("VNINDEX", up))
    db.add_all(_bars("QUOTED", up, newest_source="quote"))
    db.add_all(_bars("SHORT", up[:40]))
    db.commit()
    windows, eligible = load_windows(db, AS_OF)
    assert eligible == 1
    assert set(windows) == {"ETF1"}
    assert windows["ETF1"].window_end == AS_OF
    assert len(windows["ETF1"].closes) == 90


def test_failed_run_leaves_previous_hits(client, db, monkeypatch):
    up = _rising()
    db.add_all([_symbol("REF", name="Reference"), _symbol("TWIN", name="Twin")])
    db.add_all(_bars("REF", up))
    db.add_all(_bars("TWIN", up))
    db.commit()
    created = client.post(
        "/api/patterns",
        json={"name": "Like REF", "reference": "REF", "min_score": 0.85, "top_k": 20, "enabled": True},
    )
    assert created.status_code == 200
    body = created.json()
    assert body["kind"] == "lookalike"
    assert body["schedule"] == "daily"
    assert db.scalars(select(ScanRun)).all() == []
    sent: list[str] = []
    monkeypatch.setattr(TelegramSender, "send", lambda self, text: sent.append(text) or True)
    run_pattern_scan(db, AS_OF, Settings(telegram_bot_token="t", telegram_chat_id="c"))
    hits = client.get(f"/api/patterns/{body['id']}/hits").json()
    assert [row["ticker"] for row in hits["hits"]] == ["TWIN"]
    assert hits["hits"][0]["name"] == "Twin"
    assert hits["reference_compared"] is True
    assert "REF" not in [row["ticker"] for row in hits["hits"]]
    assert len(sent) == 1
    assert "Like REF" in sent[0]
    assert "TWIN" in sent[0]
    assert db.scalars(select(AlertDelivery)).all() == []

    def boom(_spec, _windows):
        raise RuntimeError("boom")

    monkeypatch.setattr("app.jobs.pattern_scan.method_for", lambda _kind: boom)
    run_pattern_scan(db, AS_OF, Settings(telegram_bot_token="t", telegram_chat_id="c"))
    again = client.get(f"/api/patterns/{body['id']}/hits").json()
    assert [row["ticker"] for row in again["hits"]] == ["TWIN"]
    assert again["as_of"] == AS_OF.isoformat()
    failed = db.scalars(select(ScanRun).where(ScanRun.status == "failed")).all()
    assert len(failed) == 1
    assert db.scalars(select(ScanHit).where(ScanHit.run_id == failed[0].id)).all() == []
    assert len(sent) == 1


def test_kind_lookalike_is_dispatched_through_the_registry(db, monkeypatch):
    seen: list[str] = []

    def fake(_spec, _windows):
        return MethodResult(hits=[], compared_count=1, reference_compared=True)

    def resolve(kind: str):
        seen.append(kind)
        return fake

    monkeypatch.setattr("app.jobs.pattern_scan.method_for", resolve)
    db.add(PatternDef(name="Daily", kind="lookalike", spec={"reference": "REF", "min_score": 0.85, "top_k": 20}, schedule="daily", enabled=True))
    db.add(PatternDef(name="Weekly", kind="lookalike", spec={"reference": "REF", "min_score": 0.85, "top_k": 20}, schedule="weekly", enabled=True))
    db.add(PatternDef(name="Off", kind="lookalike", spec={"reference": "REF", "min_score": 0.85, "top_k": 20}, schedule="daily", enabled=False))
    db.commit()
    run_pattern_scan(db, AS_OF, Settings())
    assert seen == ["lookalike"]
    source = (ROOT / "app/jobs/pattern_scan.py").read_text()
    assert "pearson" not in source
    assert "DnseClient" not in source
    main = (ROOT / "app/main.py").read_text()
    assert "pattern_scan" not in main
    assert "run_pattern_scan" not in main


def test_telegram_lines_for_empty_and_uncompared_reference(db, monkeypatch):
    up = _rising()
    down = list(reversed(up))
    db.add_all([_symbol("REF"), _symbol("REV")])
    db.add_all(_bars("REF", up))
    db.add_all(_bars("REV", down))
    db.add(
        PatternDef(
            name="No match",
            kind="lookalike",
            spec={"reference": "REF", "min_score": 0.85, "top_k": 20},
            schedule="daily",
            enabled=True,
        )
    )
    db.add(
        PatternDef(
            name="Missing ref",
            kind="lookalike",
            spec={"reference": "GONE", "min_score": 0.85, "top_k": 20},
            schedule="daily",
            enabled=True,
        )
    )
    db.commit()
    sent: list[str] = []
    monkeypatch.setattr(TelegramSender, "send", lambda self, text: sent.append(text) or True)
    run_pattern_scan(db, AS_OF, Settings(telegram_bot_token="t", telegram_chat_id="c"))
    assert len(sent) == 2
    assert "\n" not in sent[0]
    assert "nothing cleared the floor" in sent[0]
    assert "No match" in sent[0] and "REF" in sent[0] and AS_OF.isoformat() in sent[0]
    assert "\n" not in sent[1]
    assert "was not compared" in sent[1]
    assert "Missing ref" in sent[1] and "GONE" in sent[1]


def test_telegram_failure_keeps_ok_run(db, monkeypatch):
    up = _rising()
    db.add_all([_symbol("REF"), _symbol("TWIN")])
    db.add_all(_bars("REF", up))
    db.add_all(_bars("TWIN", up))
    db.add(
        PatternDef(
            name="Like REF",
            kind="lookalike",
            spec={"reference": "REF", "min_score": 0.85, "top_k": 20},
            schedule="daily",
            enabled=True,
        )
    )
    db.commit()

    def explode(self, text):
        raise RuntimeError("telegram down")

    monkeypatch.setattr(TelegramSender, "send", explode)
    run_pattern_scan(db, AS_OF, Settings(telegram_bot_token="t", telegram_chat_id="c"))
    run = db.scalar(select(ScanRun))
    assert run is not None
    assert run.status == "ok"
    assert db.scalars(select(ScanHit).where(ScanHit.run_id == run.id)).all()


def test_one_ticker_error_keeps_the_other_lookalikes():
    class Bad:
        @property
        def closes(self):
            raise RuntimeError("bad bars")

    day = date(2026, 9, 28)
    closes = [float(i) for i in range(90)]
    ref = Window(closes=closes, window_start=day, window_end=day)
    good = Window(closes=list(closes), window_start=day, window_end=day)
    result = score_lookalike({"reference": "REF", "min_score": 0.85}, {"REF": ref, "GOOD": good, "BAD": Bad()})
    assert [hit.ticker for hit in result.hits] == ["GOOD"]
    assert result.errors[0][0] == "BAD"
    assert "RuntimeError" in result.errors[0][2]


def test_messages_are_one_line_when_nothing_matches():
    result = MethodResult(hits=[], compared_count=3, reference_compared=True)
    text = format_scan_message("Name", "REF", AS_OF, result)
    assert text.count("\n") == 0
    skipped = format_scan_message("Name", "REF", AS_OF, MethodResult([], 0, False))
    assert skipped.count("\n") == 0
    assert "was not compared" in skipped


def test_weekday_before_close_does_not_scan(db):
    feed = Feed(["VCB"])
    feed.bars["VCB"] = [date(2026, 9, 25)]
    now = datetime(2026, 9, 28, 10, 0, tzinfo=ICT)
    assert allows_official_bar(now) is False
    assert run_once(db, _settings(), feed.client(), now=now) == 0
    assert db.scalars(select(ScanRun)).all() == []


def test_after_close_and_weekend_do_not_scan(db):
    db.add(
        PatternDef(
            name="Like VCB",
            kind="lookalike",
            spec={"reference": "VCB", "min_score": 0.85, "top_k": 20},
            schedule="daily",
            enabled=True,
        )
    )
    db.commit()
    feed = Feed(["VCB"])
    feed.bars["VCB"] = [date(2026, 9, 25), date(2026, 9, 28)]
    assert run_once(db, _settings(), feed.client(), now=datetime(2026, 9, 28, 16, 30, tzinfo=ICT)) == 0
    weekend = datetime(2026, 9, 26, 12, 0, tzinfo=ICT)
    assert allows_official_bar(weekend) is True
    assert run_once(db, _settings(), feed.client(), now=weekend) == 0
    assert db.scalars(select(ScanRun)).all() == []
    backfill = (ROOT / "app/jobs/backfill.py").read_text()
    assert "pattern_scan" not in backfill
    assert "run_pattern_scan" not in backfill
    quotes = (ROOT / "app/main.py").read_text().split("def _run_quotes", 1)[1].split("\ndef ", 1)[0]
    assert "pattern_scan" not in quotes


def test_early_exits_do_not_scan(db, engine):
    assert run_once(db, Settings(dnse_api_key="", dnse_api_secret=""), now=datetime(2026, 9, 28, 16, 30, tzinfo=ICT)) == EXIT_FATAL
    other = engine.connect()
    other.execute(text("SELECT GET_LOCK('finmon_backfill', 0)"))
    other.commit()
    try:
        assert run_once(db, _settings(), now=datetime(2026, 9, 28, 16, 30, tzinfo=ICT)) == EXIT_LOCK
    finally:
        other.execute(text("SELECT RELEASE_LOCK('finmon_backfill')"))
        other.close()

    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(401, json={"message": "no"})

    client = DnseClient(_settings(), transport=httpx.MockTransport(handler))
    assert run_once(db, _settings(), client, now=datetime(2026, 9, 28, 16, 30, tzinfo=ICT)) == EXIT_FATAL
    assert db.scalars(select(ScanRun)).all() == []


def test_scan_press_scores_one_lookalike(client, db, monkeypatch):
    up = _rising()
    db.add_all([_symbol("REF", name="Reference"), _symbol("TWIN", name="Twin"), _symbol("OTHER")])
    db.add_all(_bars("REF", up))
    db.add_all(_bars("TWIN", up))
    db.add_all(_bars("OTHER", list(reversed(up))))
    db.commit()
    first = client.post(
        "/api/patterns",
        json={"name": "Like REF", "reference": "REF", "min_score": 0.85, "top_k": 20, "enabled": True},
    )
    second = client.post(
        "/api/patterns",
        json={"name": "Like OTHER", "reference": "OTHER", "min_score": 0.85, "top_k": 20, "enabled": True},
    )
    assert first.status_code == 200
    assert second.status_code == 200
    saved = first.json()
    sent: list[str] = []
    monkeypatch.setattr(TelegramSender, "send", lambda self, text: sent.append(text) or True)
    scanned = client.post(f"/api/patterns/{saved['id']}/scan")
    assert scanned.status_code == 200
    assert scanned.json()["status"] == "accepted"
    assert isinstance(scanned.json()["run_id"], int)
    wait_background_scans()
    db.rollback()
    db.expire_all()
    body = client.get(f"/api/patterns/{saved['id']}/hits").json()
    assert [row["ticker"] for row in body["hits"]] == ["TWIN"]
    assert "REF" not in [row["ticker"] for row in body["hits"]]
    assert body["reference_compared"] is True
    assert len(sent) == 1
    assert "Like REF" in sent[0] and "TWIN" in sent[0]
    runs = list(db.scalars(select(ScanRun)).all())
    assert len(runs) == 1
    assert runs[0].pattern_id == saved["id"]
    assert runs[0].status == "ok"

    def boom(_spec, _windows):
        raise RuntimeError("boom")

    monkeypatch.setattr("app.jobs.pattern_scan.method_for", lambda _kind: boom)
    failed = client.post(f"/api/patterns/{saved['id']}/scan")
    assert failed.status_code == 200
    assert failed.json()["status"] == "accepted"
    wait_background_scans()
    db.rollback()
    db.expire_all()
    again = client.get(f"/api/patterns/{saved['id']}/hits").json()
    assert [row["ticker"] for row in again["hits"]] == ["TWIN"]
    assert len(sent) == 1
    other = client.post(f"/api/patterns/{second.json()['id']}/scan")
    assert other.status_code == 200
    assert other.json()["status"] == "accepted"
    wait_background_scans()
    db.rollback()
    db.expire_all()
    failed_runs = list(db.scalars(select(ScanRun).where(ScanRun.status == "failed")).all())
    assert {run.pattern_id for run in failed_runs} == {saved["id"], second.json()["id"]}

    off = client.put(
        f"/api/patterns/{saved['id']}",
        json={"name": "Like REF", "reference": "REF", "min_score": 0.85, "top_k": 20, "enabled": False},
    )
    assert off.status_code == 200
    assert client.post(f"/api/patterns/{saved['id']}/scan").status_code == 400
    other = db.get(PatternDef, second.json()["id"])
    assert other is not None
    other.spec = {"reference": " ", "min_score": 0.85, "top_k": 20}
    db.commit()
    assert client.post(f"/api/patterns/{other.id}/scan").status_code == 400
    named = client.post("/api/patterns", json={"name": "Bottoms", "kind": "named", "pattern": "double_bottom", "enabled": True})
    assert named.status_code == 200
    assert client.post(f"/api/patterns/{named.json()['id']}/scan").status_code == 404


def test_lookalike_anchor_prefers_the_stored_window_end():
    from app.routers.patterns import _lookalike_anchor

    hit = ScanHit(
        ticker="NEAR",
        score=0.9,
        window_start=date(2026, 1, 1),
        window_end=date(2026, 1, 2),
    )
    assert _lookalike_anchor(hit, date(2026, 2, 1)) == date(2026, 1, 2)
    hit.window_end = None
    assert _lookalike_anchor(hit, date(2026, 2, 1)) == date(2026, 2, 1)


def test_lookalike_hits_filter_right_edge_from_window_end_without_load_windows(client, db, engine, monkeypatch):
    calls = {"windows": 0}

    def windows(*_args, **_kwargs):
        calls["windows"] += 1
        return {}, 0

    monkeypatch.setattr("app.jobs.pattern_scan.load_windows", windows)
    days = [date(2026, 1, 1) + timedelta(days=i) for i in range(30)]
    newest = days[-1]
    near = days[-2]
    far = days[-16]
    closes = [float(i + 1) for i in range(30)]
    pattern = PatternDef(
        name="Like REF",
        kind="lookalike",
        spec={"reference": "REF", "min_score": 0.85, "top_k": 20},
        schedule="daily",
        enabled=True,
    )
    db.add(pattern)
    db.add_all([_symbol("NEAR", name="Near"), _symbol("FAR", name="Far"), _symbol("EXTRA", name="Extra")])
    db.add_all(_bars("NEAR", closes, as_of=newest))
    db.add_all(_bars("FAR", closes, as_of=newest))
    db.add_all(_bars("EXTRA", closes, as_of=newest))
    db.commit()
    run = ScanRun(
        pattern_id=pattern.id,
        started_at=datetime(2026, 10, 1, 8, 0),
        finished_at=datetime(2026, 10, 1, 8, 0),
        status="ok",
        eligible_count=2,
        compared_count=2,
        as_of=newest,
        reference_compared=True,
        request={"reference": "REF"},
    )
    db.add(run)
    db.flush()
    db.add_all(
        [
            ScanHit(
                run_id=run.id,
                pattern_id=pattern.id,
                ticker="NEAR",
                score=0.9,
                window_start=near,
                window_end=near,
            ),
            ScanHit(
                run_id=run.id,
                pattern_id=pattern.id,
                ticker="FAR",
                score=0.7,
                window_start=far,
                window_end=far,
            ),
        ]
    )
    db.commit()

    def listed(params: dict | None = None) -> list[str]:
        response = client.get(f"/api/patterns/{pattern.id}/hits", params=params or {})
        assert response.status_code == 200
        return [row["ticker"] for row in response.json()["hits"]]

    statements: list[tuple[str, object]] = []

    def before(_conn, _cursor, statement, parameters, _context, _executemany):
        statements.append((statement, parameters))

    event.listen(engine, "before_cursor_execute", before)
    try:
        assert listed() == ["NEAR", "FAR"]
        fresh = listed({"right_edge": 10})
    finally:
        event.remove(engine, "before_cursor_execute", before)

    assert calls["windows"] == 0
    assert fresh == ["NEAR"]
    daily = [(statement, params) for statement, params in statements if "daily_bar" in statement.lower()]
    assert len(daily) == 1
    statement, params = daily[0]
    blob = f"{statement} {params!r}".upper()
    assert "limit" in statement.lower()
    assert "NEAR" in blob and "FAR" in blob
    assert "EXTRA" not in blob
    assert listed({"right_edge": 20}) == ["NEAR", "FAR"]
    assert {hit.ticker for hit in db.scalars(select(ScanHit).where(ScanHit.run_id == run.id)).all()} == {"NEAR", "FAR"}

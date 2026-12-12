from datetime import date, datetime, timedelta

from sqlalchemy import event, select

from app.clients.telegram import TelegramSender
from app.jobs.pattern_scan import wait_background_scans
from app.models import DailyBar, PatternDef, ScanHit, ScanRun
from tests.test_named_patterns import _bar, _double_bottom, _ohlc, _series, _window
from tests.test_pattern_compare import AS_OF, _symbol


def _quiet(monkeypatch) -> None:
    monkeypatch.setattr(TelegramSender, "send", lambda self, text: True)


def _settle(db) -> None:
    wait_background_scans()
    db.rollback()
    db.expire_all()


def _hit_fields(row: dict) -> dict:
    return {
        "pattern": row["pattern"],
        "score": row["score"],
        "state": row["state"],
        "run_id": row["run_id"],
        "swings": row["swings"],
    }


def test_market_hits_stay_when_a_ticker_run_adds_another_name(client, db, monkeypatch):
    _quiet(monkeypatch)
    pattern = _double_bottom(74, 82, 89)
    flat = _window(_series())
    for ticker, name in (("ACV", "Airports"), ("XMD", "XMD"), ("VHM", "Vinhomes")):
        db.add(_symbol(ticker, name=name))
    db.add_all(_ohlc("ACV", pattern))
    db.add_all(_ohlc("XMD", pattern))
    db.add_all(_ohlc("VHM", flat))
    db.commit()

    market = client.post("/api/named-scans", json={"patterns": ["double_bottom"], "scope": "all"})
    assert market.status_code == 200
    assert market.json()["status"] == "accepted"
    assert market.json()["run_id"]
    _settle(db)
    body = client.get("/api/named-scans").json()
    assert [hit["ticker"] for hit in body["hits"]] == ["ACV", "XMD"]
    market_run = db.scalars(select(ScanRun).where(ScanRun.status == "ok")).one()
    assert market_run.request["compared"] == ["ACV", "VHM", "XMD"]
    acv = next(hit for hit in body["hits"] if hit["ticker"] == "ACV")
    symbol = client.get("/api/symbols/ACV/named-patterns").json()
    assert symbol["matches"]
    assert _hit_fields(symbol["matches"][0]) == _hit_fields(acv)
    assert client.get("/api/symbols/VHM/named-patterns").json()["matches"] == []

    for row in list(db.scalars(select(DailyBar).where(DailyBar.ticker == "VHM")).all()):
        db.delete(row)
    db.commit()
    db.add_all(_ohlc("VHM", pattern))
    db.commit()
    added = client.post("/api/symbols/VHM/named-patterns", json={"patterns": ["double_bottom"]})
    assert added.status_code == 200
    mixed = client.get("/api/named-scans").json()["hits"]
    assert [hit["ticker"] for hit in mixed] == ["ACV", "VHM", "XMD"]
    by_ticker = {hit["ticker"]: hit for hit in mixed}
    assert by_ticker["VHM"]["run_id"] != by_ticker["ACV"]["run_id"]
    assert by_ticker["XMD"]["run_id"] == by_ticker["ACV"]["run_id"]
    assert client.get("/api/symbols/VHM/named-patterns").json()["matches"][0]["run_id"] == by_ticker["VHM"]["run_id"]

    for row in db.scalars(select(DailyBar).where(DailyBar.ticker == "ACV")).all():
        row.open = row.high = row.low = row.close = 105
    db.commit()
    cleared = client.post("/api/symbols/ACV/named-patterns", json={"patterns": ["double_bottom"]})
    assert cleared.status_code == 200
    assert cleared.json()["matches"] == []
    left = client.get("/api/named-scans").json()["hits"]
    assert [hit["ticker"] for hit in left] == ["VHM", "XMD"]
    assert client.get("/api/symbols/ACV/named-patterns").json()["matches"] == []
    assert db.scalars(select(ScanHit).where(ScanHit.ticker == "ACV", ScanHit.run_id == market_run.id)).all()
    kept = {hit["ticker"]: hit["run_id"] for hit in left}
    assert kept["VHM"] == by_ticker["VHM"]["run_id"]
    assert kept["XMD"] == by_ticker["XMD"]["run_id"]

    def boom(*_args, **_kwargs):
        raise RuntimeError("boom")

    monkeypatch.setattr("app.jobs.pattern_scan.detect", boom)
    failed = client.post("/api/symbols/XMD/named-patterns", json={"patterns": ["double_bottom"]})
    assert failed.status_code == 200
    assert failed.json()["errors"][0]["ticker"] == "XMD"
    assert "RuntimeError" in failed.json()["errors"][0]["error"]
    after = client.get("/api/named-scans").json()["hits"]
    assert [hit["ticker"] for hit in after] == ["VHM", "XMD"]
    assert {hit["ticker"]: hit["run_id"] for hit in after}["XMD"] == kept["XMD"]
    bad = db.scalars(select(ScanRun).order_by(ScanRun.id.desc())).first()
    assert bad.status == "ok"
    assert bad.request["errors"][0]["pattern"] == "double_bottom"
    assert db.scalars(select(ScanHit).where(ScanHit.run_id == bad.id)).all() == []


def _bars(ticker: str, days: list[date]) -> list[DailyBar]:
    return [
        DailyBar(
            ticker=ticker,
            date=day,
            open=100,
            high=110,
            low=90,
            close=100,
            volume=1,
            value=0,
            source="dnse",
        )
        for day in days
    ]


def _swings(day: date, confirmed: date | None = None) -> dict:
    payload = {
        "pattern": "double_bottom",
        "points": [{"role": "low", "date": day.isoformat(), "price": 90}],
        "neckline": [],
    }
    if confirmed is not None:
        payload["confirmed_on"] = confirmed.isoformat()
    return payload


def _store(db, pattern: PatternDef, request: dict, hits: list[tuple[str, float, dict]]) -> ScanRun:
    now = datetime(2026, 10, 1, 8, 0)
    run = ScanRun(
        pattern_id=pattern.id,
        started_at=now,
        finished_at=now,
        status="ok",
        eligible_count=len(hits),
        compared_count=len(request.get("compared") or request.get("tickers") or []),
        as_of=AS_OF,
        reference_compared=False,
        request=request,
    )
    db.add(run)
    db.flush()
    for ticker, score, swings in hits:
        db.add(
            ScanHit(
                run_id=run.id,
                pattern_id=pattern.id,
                ticker=ticker,
                score=score,
                window_start=AS_OF,
                window_end=AS_OF,
                swings=swings,
                state="confirmed" if "confirmed_on" in swings else "forming",
            )
        )
    db.commit()
    return run


def _head_and_shoulders():
    series = _series()
    _bar(series, 62, 120, 112, 118)
    _bar(series, 68, 96, 90, 92)
    _bar(series, 74, 140, 130, 136)
    _bar(series, 80, 80, 70, 74)
    _bar(series, 86, 120, 112, 118)
    return _window(series)


def _double_top():
    series = _series()
    _bar(series, 74, 130, 120, 125)
    _bar(series, 82, 96, 90, 92)
    _bar(series, 89, 130, 120, 125)
    return _window(series)


def _pairs(hits: list[dict]) -> list[tuple[str, str]]:
    return [(hit["ticker"], hit["pattern"]) for hit in hits]


def test_each_symbol_and_pattern_keeps_its_latest_result(client, db, monkeypatch):
    _quiet(monkeypatch)
    for ticker, name in (("ACV", "Airports"), ("XMD", "XMD"), ("VHM", "Vinhomes")):
        db.add(_symbol(ticker, name=name))
    db.add_all(_ohlc("ACV", _double_bottom(74, 82, 89)))
    db.add_all(_ohlc("XMD", _head_and_shoulders()))
    db.add_all(_ohlc("VHM", _window(_series())))
    db.commit()

    market = client.post(
        "/api/named-scans",
        json={"patterns": ["double_bottom", "head_and_shoulders"], "scope": "all"},
    )
    assert market.status_code == 200
    assert market.json()["status"] == "accepted"
    assert market.json()["run_id"]
    _settle(db)
    market_hits = client.get("/api/named-scans").json()["hits"]
    assert _pairs(market_hits) == [("ACV", "double_bottom"), ("XMD", "head_and_shoulders")]
    acv_run = next(hit["run_id"] for hit in market_hits if hit["ticker"] == "ACV")

    for row in list(db.scalars(select(DailyBar).where(DailyBar.ticker == "VHM")).all()):
        db.delete(row)
    db.commit()
    db.add_all(_ohlc("VHM", _double_top()))
    db.commit()
    added = client.post("/api/symbols/VHM/named-patterns", json={"patterns": ["double_top"]})
    assert added.status_code == 200
    mixed = client.get("/api/named-scans").json()["hits"]
    assert _pairs(mixed) == [
        ("ACV", "double_bottom"),
        ("VHM", "double_top"),
        ("XMD", "head_and_shoulders"),
    ]
    acv = next(hit for hit in mixed if hit["ticker"] == "ACV" and hit["pattern"] == "double_bottom")
    symbol = client.get("/api/symbols/ACV/named-patterns").json()["matches"]
    assert len(symbol) == 1
    match = symbol[0]
    assert match["pattern"] == acv["pattern"] == "double_bottom"
    assert match["score"] == acv["score"]
    assert match["state"] == acv["state"]
    assert match["run_id"] == acv["run_id"] == acv_run
    assert match["swings"] == acv["swings"]

    missed = client.post("/api/symbols/ACV/named-patterns", json={"patterns": ["head_and_shoulders"]})
    assert missed.status_code == 200
    assert [row["pattern"] for row in missed.json()["matches"]] == ["double_bottom"]
    assert missed.json()["matches"][0]["run_id"] == acv_run
    still = client.get("/api/named-scans").json()["hits"]
    assert _pairs(still) == _pairs(mixed)
    again = client.get("/api/symbols/ACV/named-patterns").json()["matches"][0]
    listed = next(hit for hit in still if hit["ticker"] == "ACV")
    assert again["pattern"] == listed["pattern"] == "double_bottom"
    assert again["run_id"] == listed["run_id"] == acv_run
    assert again["swings"] == listed["swings"]

    for row in db.scalars(select(DailyBar).where(DailyBar.ticker == "ACV")).all():
        row.open = row.high = row.low = row.close = 105
    db.commit()
    cleared = client.post("/api/symbols/ACV/named-patterns", json={"patterns": ["double_bottom"]})
    assert cleared.status_code == 200
    assert cleared.json()["matches"] == []
    left = client.get("/api/named-scans").json()["hits"]
    assert _pairs(left) == [("VHM", "double_top"), ("XMD", "head_and_shoulders")]
    assert client.get("/api/symbols/ACV/named-patterns").json()["matches"] == []
    assert client.get("/api/symbols/XMD/named-patterns").json()["matches"][0]["pattern"] == "head_and_shoulders"
    assert client.get("/api/symbols/VHM/named-patterns").json()["matches"][0]["pattern"] == "double_top"
    assert db.scalars(select(ScanHit).where(ScanHit.ticker == "ACV", ScanHit.run_id == acv_run)).all()


def test_stored_hits_stay_without_counting_sessions_on_read(client, db, engine, monkeypatch):
    calls = {"windows": 0}

    def windows(*_args, **_kwargs):
        calls["windows"] += 1
        return {}, 0

    monkeypatch.setattr("app.jobs.pattern_scan.load_windows", windows)
    days = [date(2026, 1, 1) + timedelta(days=i) for i in range(30)]
    pattern = PatternDef(name="Named patterns", kind="named", spec={"manual": True}, schedule="manual", enabled=False)
    db.add(pattern)
    for ticker in ("NEAR", "FAR", "LATE", "GONE"):
        db.add(_symbol(ticker))
        db.add_all(_bars(ticker, days))
    db.commit()
    run = _store(
        db,
        pattern,
        {
            "mode": "market",
            "patterns": ["double_bottom"],
            "scope": "all",
            "tickers": [],
            "compared": ["FAR", "GONE", "LATE", "NEAR"],
        },
        [
            ("NEAR", 0.9, _swings(days[19])),
            ("FAR", 0.8, _swings(days[18])),
            ("LATE", 0.95, _swings(days[0], days[25])),
            ("GONE", 0.7, _swings(days[0], days[18])),
        ],
    )
    statements: list[tuple[str, object]] = []
    hook = _listen(engine, statements)
    try:
        listed = client.get("/api/named-scans").json()["hits"]
    finally:
        event.remove(engine, "before_cursor_execute", hook)
    assert calls["windows"] == 0
    assert [hit["ticker"] for hit in listed] == ["LATE", "NEAR", "FAR", "GONE"]
    assert all(hit["run_id"] == run.id for hit in listed)
    daily = [(statement, params) for statement, params in statements if "daily_bar" in statement.lower()]
    assert daily
    assert all("open" not in statement.lower() for statement, _params in daily)
    assert any("limit" in statement.lower() for statement, _params in daily)
    statements.clear()
    hook = _listen(engine, statements)
    try:
        far = client.get("/api/symbols/FAR/named-patterns").json()["matches"]
    finally:
        event.remove(engine, "before_cursor_execute", hook)
    near = next(hit for hit in listed if hit["ticker"] == "NEAR")
    symbol = client.get("/api/symbols/NEAR/named-patterns").json()["matches"][0]
    assert symbol["run_id"] == near["run_id"]
    assert symbol["score"] == near["score"]
    assert symbol["pattern"] == near["pattern"]
    assert symbol["sessions_behind"] == 10
    assert far[0]["run_id"] == run.id
    assert far[0]["score"] == 0.8
    assert far[0]["sessions_behind"] == 11
    stored = {hit.ticker for hit in db.scalars(select(ScanHit).where(ScanHit.run_id == run.id)).all()}
    assert stored == {"NEAR", "FAR", "LATE", "GONE"}
    daily = [(statement, params) for statement, params in statements if "daily_bar" in statement.lower()]
    assert len(daily) == 1
    statement, params = daily[0]
    blob = f"{statement} {params!r}".upper()
    assert "FAR" in blob
    assert "NEAR" not in blob and "LATE" not in blob and "GONE" not in blob
    assert "LIMIT" not in statement.upper()
    assert "OPEN" not in statement.upper()


def test_market_run_without_compared_returns_stored_hits_until_a_later_run_replaces_a_pair(client, db, engine, monkeypatch):
    calls = {"windows": 0}

    def windows(*_args, **_kwargs):
        calls["windows"] += 1
        return {}, 0

    monkeypatch.setattr("app.jobs.pattern_scan.load_windows", windows)
    days = [date(2026, 1, 1) + timedelta(days=i) for i in range(30)]
    pattern = PatternDef(name="Named patterns", kind="named", spec={"manual": True}, schedule="manual", enabled=False)
    db.add(pattern)
    for ticker in ("KEEP", "STALE", "DROP"):
        db.add(_symbol(ticker))
        db.add_all(_bars(ticker, days))
    db.commit()
    legacy = _store(
        db,
        pattern,
        {"mode": "market", "patterns": ["double_bottom"], "scope": "all", "tickers": []},
        [
            ("KEEP", 0.9, _swings(days[-2])),
            ("STALE", 0.8, _swings(days[0])),
            ("DROP", 0.95, _swings(days[-2])),
        ],
    )
    assert "compared" not in legacy.request
    newer = _store(
        db,
        pattern,
        {
            "mode": "market",
            "patterns": ["double_bottom"],
            "scope": "all",
            "tickers": [],
            "compared": ["DROP"],
        },
        [],
    )
    statements: list[tuple[str, object]] = []
    hook = _listen(engine, statements)
    try:
        listed = client.get("/api/named-scans").json()["hits"]
    finally:
        event.remove(engine, "before_cursor_execute", hook)
    assert calls["windows"] == 0
    assert [hit["ticker"] for hit in listed] == ["KEEP", "STALE"]
    assert all(hit["run_id"] == legacy.id for hit in listed)
    daily = [(statement, params) for statement, params in statements if "daily_bar" in statement.lower()]
    assert daily
    assert all("open" not in statement.lower() for statement, _params in daily)
    assert all("DROP" not in f"{statement} {params!r}".upper() for statement, params in daily)
    statements.clear()
    hook = _listen(engine, statements)
    try:
        kept = client.get("/api/symbols/KEEP/named-patterns").json()["matches"]
        dropped = client.get("/api/symbols/DROP/named-patterns").json()["matches"]
    finally:
        event.remove(engine, "before_cursor_execute", hook)
    assert kept[0]["run_id"] == legacy.id
    assert kept[0]["score"] == 0.9
    assert kept[0]["sessions_behind"] == 1
    assert dropped == []
    assert newer.id != legacy.id
    daily = [(statement, params) for statement, params in statements if "daily_bar" in statement.lower()]
    assert len(daily) == 1
    blob = f"{daily[0][0]} {daily[0][1]!r}".upper()
    assert "KEEP" in blob
    assert "STALE" not in blob and "DROP" not in blob


def test_old_market_run_without_compared_covers_only_its_hits(client, db, monkeypatch):
    calls = {"windows": 0}

    def windows(*_args, **_kwargs):
        calls["windows"] += 1
        return {}, 0

    monkeypatch.setattr("app.jobs.pattern_scan.load_windows", windows)
    pattern_window = _double_bottom(74, 82, 89)
    pattern = PatternDef(name="Named patterns", kind="named", spec={"manual": True}, schedule="manual", enabled=False)
    db.add(pattern)
    db.add(_symbol("ACV", name="Airports"))
    db.add(_symbol("XMD"))
    db.add(_symbol("SHORT"))
    db.add(_symbol("BOND", typ="bond", board="HCX"))
    db.add_all(_ohlc("ACV", pattern_window))
    db.add_all(_ohlc("XMD", pattern_window))
    db.add_all(_ohlc("SHORT", _window(_series(40))))
    db.add_all(_bars("BOND", [AS_OF]))
    db.commit()
    short = _store(
        db,
        pattern,
        {"mode": "ticker", "patterns": ["double_bottom"], "scope": "ticker", "tickers": ["SHORT"]},
        [("SHORT", 0.9, _swings(AS_OF))],
    )
    xmd = _store(
        db,
        pattern,
        {"mode": "ticker", "patterns": ["double_bottom"], "scope": "ticker", "tickers": ["XMD"]},
        [("XMD", 0.99, _swings(AS_OF))],
    )
    market = _store(
        db,
        pattern,
        {"mode": "market", "patterns": ["double_bottom"], "scope": "all", "tickers": []},
        [("ACV", 0.8, _swings(AS_OF)), ("BOND", 0.7, _swings(AS_OF))],
    )
    assert "compared" not in market.request
    now = datetime(2026, 10, 2, 8, 0)
    db.add(
        ScanRun(
            pattern_id=pattern.id,
            started_at=now,
            finished_at=now,
            status="failed",
            eligible_count=0,
            compared_count=0,
            as_of=AS_OF,
            reference_compared=False,
            request={
                "mode": "market",
                "patterns": ["double_bottom"],
                "scope": "all",
                "tickers": [],
                "compared": ["ACV", "BOND", "SHORT", "XMD"],
            },
        )
    )
    db.commit()
    listed = client.get("/api/named-scans").json()["hits"]
    assert [hit["ticker"] for hit in listed] == ["XMD", "SHORT", "ACV", "BOND"]
    assert calls["windows"] == 0
    by_ticker = {hit["ticker"]: hit for hit in listed}
    assert by_ticker["SHORT"]["run_id"] == short.id
    assert by_ticker["XMD"]["run_id"] == xmd.id
    assert by_ticker["ACV"]["run_id"] == market.id
    assert by_ticker["BOND"]["run_id"] == market.id
    assert db.scalars(select(ScanHit).where(ScanHit.ticker == "XMD")).all()
    assert client.get("/api/symbols/XMD/named-patterns").json()["matches"][0]["run_id"] == xmd.id
    assert client.get("/api/symbols/ACV/named-patterns").json()["matches"][0]["run_id"] == market.id


def _listen(engine, statements: list[tuple[str, object]]):
    def before(_conn, _cursor, statement, parameters, _context, _executemany):
        statements.append((statement, parameters))

    event.listen(engine, "before_cursor_execute", before)
    return before


def test_match_list_filters_right_edge_and_state_without_load_windows(client, db, engine, monkeypatch):
    calls = {"windows": 0}

    def windows(*_args, **_kwargs):
        calls["windows"] += 1
        return {}, 0

    monkeypatch.setattr("app.jobs.pattern_scan.load_windows", windows)
    days = [date(2026, 1, 1) + timedelta(days=i) for i in range(30)]
    near_day = days[21]
    far_day = days[18]
    pattern = PatternDef(name="Named patterns", kind="named", spec={"manual": True}, schedule="manual", enabled=False)
    db.add(pattern)
    for ticker in ("NEAR", "FAR", "SURE", "EXTRA"):
        db.add(_symbol(ticker))
    db.add_all(_bars("NEAR", days))
    db.add_all(_bars("FAR", days))
    db.add_all(_bars("SURE", days))
    db.add_all(_bars("EXTRA", [date(2026, 1, 1) + timedelta(days=i) for i in range(90)]))
    db.commit()
    run = _store(
        db,
        pattern,
        {
            "mode": "market",
            "patterns": ["double_bottom"],
            "scope": "all",
            "tickers": [],
            "compared": ["FAR", "NEAR", "SURE"],
        },
        [
            ("NEAR", 0.9, _swings(near_day)),
            ("FAR", 0.7, _swings(far_day)),
            ("SURE", 0.8, _swings(far_day, near_day)),
        ],
    )
    statements: list[tuple[str, object]] = []
    hook = _listen(engine, statements)
    try:
        listed = client.get("/api/named-scans").json()["hits"]
        confirmed = client.get("/api/named-scans", params={"state": "confirmed"}).json()["hits"]
    finally:
        event.remove(engine, "before_cursor_execute", hook)
    assert calls["windows"] == 0
    assert [hit["ticker"] for hit in listed] == ["NEAR", "SURE", "FAR"]
    assert [hit["ticker"] for hit in confirmed] == ["SURE"]
    opened = [(statement, params) for statement, params in statements if "daily_bar" in statement.lower()]
    assert opened
    assert all("open" not in statement.lower() for statement, _params in opened)

    statements.clear()
    hook = _listen(engine, statements)
    try:
        fresh = client.get("/api/named-scans", params={"right_edge": 10}).json()["hits"]
    finally:
        event.remove(engine, "before_cursor_execute", hook)
    assert calls["windows"] == 0
    assert [hit["ticker"] for hit in fresh] == ["NEAR", "SURE"]
    daily = [(statement, params) for statement, params in statements if "daily_bar" in statement.lower()]
    assert daily
    assert all("open" not in statement.lower() for statement, _params in daily)
    blobs = [f"{statement} {params!r}" for statement, params in daily]
    assert any("limit" in statement.lower() and "NEAR" in blob and "FAR" in blob and "SURE" in blob for (statement, _params), blob in zip(daily, blobs))
    assert all("EXTRA" not in blob for blob in blobs)
    assert {hit.ticker for hit in db.scalars(select(ScanHit).where(ScanHit.run_id == run.id)).all()} == {"NEAR", "FAR", "SURE"}

    statements.clear()
    hook = _listen(engine, statements)
    try:
        wide = client.get("/api/named-scans", params={"right_edge": 20}).json()["hits"]
        only = client.get("/api/named-scans", params={"right_edge": 10, "state": "confirmed"}).json()["hits"]
    finally:
        event.remove(engine, "before_cursor_execute", hook)
    assert calls["windows"] == 0
    assert [hit["ticker"] for hit in wide] == ["NEAR", "SURE", "FAR"]
    assert [hit["ticker"] for hit in only] == ["SURE"]
    confirmed_sql = [(statement, params) for statement, params in statements if "daily_bar" in statement.lower()]
    assert confirmed_sql
    assert all("open" not in statement.lower() for statement, _params in confirmed_sql)
    assert any("FAR" in f"{statement} {params!r}" for statement, params in confirmed_sql)
    sure_only = [
        pair
        for pair in confirmed_sql
        if "SURE" in f"{pair[0]} {pair[1]!r}"
        and "NEAR" not in f"{pair[0]} {pair[1]!r}"
        and "FAR" not in f"{pair[0]} {pair[1]!r}"
    ]
    assert sure_only
    assert all("EXTRA" not in f"{statement} {params!r}" for statement, params in confirmed_sql)
    assert client.get("/api/symbols/FAR/named-patterns").json()["matches"][0]["score"] == 0.7


def test_symbol_scan_counts_sessions_after_the_anchor_and_keeps_older_hits(client, db, engine, monkeypatch):
    calls = {"windows": 0}

    def windows(*_args, **_kwargs):
        calls["windows"] += 1
        return {}, 0

    monkeypatch.setattr("app.jobs.pattern_scan.load_windows", windows)
    days = [date(2026, 1, 1) + timedelta(days=i) for i in range(30)]
    fresh = days[-9]
    aged = days[-12]
    pattern = PatternDef(name="Named patterns", kind="named", spec={"manual": True}, schedule="manual", enabled=False)
    db.add(pattern)
    db.add(_symbol("ACV", name="Airports"))
    db.add(_symbol("OTHER", name="Other"))
    db.add_all(_bars("ACV", days))
    db.add_all(_bars("OTHER", days))
    db.commit()
    current = _swings(fresh)
    current["pattern"] = "double_bottom"
    older = _swings(days[0], aged)
    older["pattern"] = "double_top"
    other = _swings(days[-1])
    _store(
        db,
        pattern,
        {
            "mode": "market",
            "patterns": ["double_bottom", "double_top"],
            "scope": "all",
            "tickers": [],
            "compared": ["ACV", "OTHER"],
        },
        [
            ("ACV", 0.91, current),
            ("ACV", 0.8, older),
            ("OTHER", 0.7, other),
        ],
    )
    statements: list[tuple[str, object]] = []
    hook = _listen(engine, statements)
    try:
        body = client.get("/api/symbols/ACV/named-patterns").json()
    finally:
        event.remove(engine, "before_cursor_execute", hook)
    assert calls["windows"] == 0
    matches = {row["pattern"]: row for row in body["matches"]}
    assert set(matches) == {"double_bottom", "double_top"}
    assert matches["double_bottom"]["sessions_behind"] == 8
    assert matches["double_top"]["sessions_behind"] == 11
    daily = [(statement, params) for statement, params in statements if "daily_bar" in statement.lower()]
    assert len(daily) == 1
    statement, params = daily[0]
    blob = f"{statement} {params!r}".upper()
    assert "ACV" in blob
    assert "OTHER" not in blob
    assert "LIMIT" not in statement.upper()
    assert "OPEN" not in statement.upper()
    listed = client.get("/api/named-scans", params={"right_edge": 10}).json()["hits"]
    assert not any(hit["ticker"] == "ACV" and hit["pattern"] == "double_top" for hit in listed)
    assert any(hit["ticker"] == "ACV" and hit["pattern"] == "double_bottom" for hit in listed)


def test_symbol_keeps_two_patterns_from_two_runs_with_each_run_time(client, db):
    days = [date(2026, 1, 1) + timedelta(days=i) for i in range(20)]
    anchor = days[-3]
    pattern = PatternDef(name="Named patterns", kind="named", spec={"manual": True}, schedule="manual", enabled=False)
    db.add(pattern)
    db.add(_symbol("ACV", name="Airports"))
    db.add_all(_bars("ACV", days))
    db.commit()
    bottom = _swings(anchor)
    top = _swings(anchor)
    top["pattern"] = "double_top"
    started = datetime(2026, 10, 16, 1, 30)
    finished = datetime(2026, 10, 17, 7, 5)
    older = ScanRun(
        pattern_id=pattern.id,
        started_at=started,
        finished_at=None,
        status="ok",
        eligible_count=1,
        compared_count=1,
        as_of=days[-1],
        reference_compared=False,
        request={
            "mode": "market",
            "patterns": ["double_bottom"],
            "scope": "all",
            "tickers": [],
            "compared": ["ACV"],
        },
    )
    db.add(older)
    db.flush()
    db.add(
        ScanHit(
            run_id=older.id,
            pattern_id=pattern.id,
            ticker="ACV",
            score=0.91,
            window_start=anchor,
            window_end=days[-1],
            swings=bottom,
            state="forming",
        )
    )
    newer = ScanRun(
        pattern_id=pattern.id,
        started_at=datetime(2026, 10, 17, 7, 0),
        finished_at=finished,
        status="ok",
        eligible_count=1,
        compared_count=1,
        as_of=days[-1],
        reference_compared=False,
        request={"mode": "ticker", "patterns": ["double_top"], "tickers": ["ACV"]},
    )
    db.add(newer)
    db.flush()
    db.add(
        ScanHit(
            run_id=newer.id,
            pattern_id=pattern.id,
            ticker="ACV",
            score=0.8,
            window_start=anchor,
            window_end=days[-1],
            swings=top,
            state="confirmed",
        )
    )
    db.commit()

    symbol = client.get("/api/symbols/ACV/named-patterns").json()["matches"]
    listed = [hit for hit in client.get("/api/named-scans").json()["hits"] if hit["ticker"] == "ACV"]
    by_pattern = {row["pattern"]: row for row in symbol}
    listed_by_pattern = {row["pattern"]: row for row in listed}
    assert set(by_pattern) == {"double_bottom", "double_top"}
    assert by_pattern["double_bottom"]["run_id"] == older.id
    assert by_pattern["double_top"]["run_id"] == newer.id
    assert by_pattern["double_bottom"]["scanned_at"] == "2026-10-16T01:30:00"
    assert by_pattern["double_top"]["scanned_at"] == "2026-10-17T07:05:00"
    assert by_pattern["double_bottom"]["scanned_at"] == listed_by_pattern["double_bottom"]["scanned_at"]
    assert by_pattern["double_top"]["scanned_at"] == listed_by_pattern["double_top"]["scanned_at"]

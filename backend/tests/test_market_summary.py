from datetime import date, datetime, timedelta

from sqlalchemy import event, select

from app.models import CompanyCache, DailyBar, Symbol


def _symbol(ticker: str, *, board: str = "HOSE", typ: str = "stock") -> Symbol:
    return Symbol(ticker=ticker, name=ticker, board=board, type=typ, listed=True)


def _bar(
    ticker: str,
    day: date,
    close: int,
    *,
    value: int = 0,
    volume: int = 1,
    source: str = "dnse",
) -> DailyBar:
    return DailyBar(
        ticker=ticker,
        date=day,
        open=close,
        high=close,
        low=close,
        close=close,
        volume=volume,
        value=value,
        source=source,
    )


def _index_days(count: int, start: date = date(2024, 1, 1)) -> list[date]:
    return [start + timedelta(days=i) for i in range(count)]


def test_summary_is_thirty_vnindex_sessions(client, db):
    days = _index_days(40)
    db.add(_symbol("VNINDEX", typ="index"))
    for i, day in enumerate(days):
        db.add(_bar("VNINDEX", day, 100_000 + i * 100))
    db.add(_symbol("OLD"))
    db.add(_bar("OLD", date(2020, 6, 1), 10, value=9_000_000_000_000))
    quote_day = days[-1] + timedelta(days=1)
    db.add(_bar("VNINDEX", quote_day, 999_999, source="quote"))
    db.commit()

    resp = client.get("/api/market/summary")
    assert resp.status_code == 200
    body = resp.json()
    assert body["sessions"] == 30
    assert len(body["days"]) == 30
    assert len(body["index"]["closes"]) == 30
    assert body["as_of"] == quote_day.isoformat()
    assert body["days"][0]["date"] == days[-29].isoformat()
    assert body["days"][-1]["date"] == quote_day.isoformat()
    assert body["index"]["close"] == 9999.99
    assert all(day["value"] == 0 for day in body["days"])
    ignored = client.get("/api/market/summary", params={"sessions": 7})
    assert ignored.status_code == 200
    assert ignored.json()["sessions"] == 30
    assert len(ignored.json()["days"]) == 30


def test_index_change_uses_point_scale(client, db):
    days = _index_days(31)
    db.add(_symbol("VNINDEX", typ="index"))
    stored = [100_000 + i * 100 for i in range(30)] + [102_550]
    for day, close in zip(days, stored):
        db.add(_bar("VNINDEX", day, close))
    db.commit()

    body = client.get("/api/market/summary").json()
    window = stored[-30:]
    previous = window[-2]
    assert body["index"]["closes"] == [close / 100 for close in window]
    assert body["index"]["close"] == 1025.50
    assert body["index"]["change"] == round((102_550 - previous) / 100, 2)
    assert body["index"]["change_pct"] == round((102_550 - previous) / previous * 100, 2)
    assert body["index"]["change"] != round((102_550 - window[0]) / 100, 2)
    assert body["index"]["close"] != 102_550


def test_breadth_counts_missing_bar_and_flat_close(client, db):
    days = _index_days(8)
    db.add(_symbol("VNINDEX", typ="index"))
    for day in days:
        db.add(_bar("VNINDEX", day, 120_000))
    previous, latest = days[-2], days[-1]
    db.add(_symbol("AAA"))
    db.add(_bar("AAA", previous, 10, value=100))
    db.add(_bar("AAA", latest, 12, value=100))
    db.add(_symbol("BBB"))
    db.add(_bar("BBB", previous, 10, value=200))
    db.add(_bar("BBB", latest, 8, value=200))
    db.add(_symbol("CCC"))
    db.add(_bar("CCC", previous, 10, value=300))
    db.add(_bar("CCC", latest, 10, value=300))
    db.add(_symbol("DDD"))
    db.add(_bar("DDD", previous, 10, value=400))
    db.add(_symbol("EEE"))
    db.add(_bar("EEE", latest, 10, value=50))
    db.add(_symbol("FFF", typ="index"))
    db.add(_bar("FFF", previous, 10, value=9_000))
    db.add(_bar("FFF", latest, 20, value=9_000))
    db.add(_symbol("GGG", typ="bond"))
    db.add(_bar("GGG", previous, 10, value=9_000))
    db.add(_bar("GGG", latest, 11, value=9_000))
    db.add(_symbol("HHH", typ="warrant"))
    db.add(_bar("HHH", previous, 10, value=9_000))
    db.add(_bar("HHH", latest, 11, value=9_000))
    db.add(_symbol("III", board="HNX"))
    db.add(_bar("III", previous, 10, value=9_000))
    db.add(_bar("III", latest, 11, value=9_000))
    db.add(_symbol("JJJ", typ="etf"))
    db.add(_bar("JJJ", previous, 5, value=25))
    db.add(_bar("JJJ", latest, 6, value=25))
    db.add(_symbol("KKK", typ="futures"))
    db.add(_bar("KKK", previous, 5, value=9_000))
    db.add(_bar("KKK", latest, 9, value=9_000))
    db.add(_symbol("LLL"))
    db.add(_bar("LLL", days[-3], 10, value=80))
    db.add(_bar("LLL", latest, 15, value=80))
    db.add(_symbol("MMM"))
    db.add(_bar("MMM", previous, 10, value=1))
    db.add(_bar("MMM", latest, 1, value=999_999, source="quote"))
    db.commit()

    day = client.get("/api/market/summary").json()["days"][-1]
    assert day["date"] == latest.isoformat()
    assert day["up"] == 2
    assert day["down"] == 2
    assert day["flat"] == 1
    assert day["value"] == 100 + 200 + 300 + 50 + 25 + 80 + 999_999


def test_value_sum_and_all_zero_window(client, db):
    days = _index_days(3)
    db.add(_symbol("VNINDEX", typ="index"))
    for day in days:
        db.add(_bar("VNINDEX", day, 110_000))
    db.add(_symbol("AAA"))
    db.add(_symbol("BBB", typ="etf"))
    db.add(_bar("AAA", days[-2], 10, value=1_000))
    db.add(_bar("AAA", days[-1], 11, value=4_000))
    db.add(_bar("BBB", days[-2], 10, value=500))
    db.add(_bar("BBB", days[-1], 9, value=6_000))
    db.commit()

    body = client.get("/api/market/summary").json()
    assert [day["value"] for day in body["days"]] == [0, 1_500, 10_000]
    assert len(body["days"]) == 3

    for row in db.scalars(select(DailyBar)):
        row.value = 0
    db.commit()
    empty = client.get("/api/market/summary").json()
    assert len(empty["days"]) == 3
    assert [day["value"] for day in empty["days"]] == [0, 0, 0]


def test_summary_query_stays_on_the_session_dates(client, db, engine):
    days = _index_days(10)
    db.add(_symbol("VNINDEX", typ="index"))
    for day in days:
        db.add(_bar("VNINDEX", day, 100_000))
    for i in range(40):
        ticker = f"H{i:03d}"
        db.add(_symbol(ticker))
        db.add(_bar(ticker, days[-1], 10 + i, value=i + 1))
        db.add(_bar(ticker, days[0], 10, value=1))
        db.add(_bar(ticker, date(2019, 1, 1), 10, value=50_000))
    db.commit()

    statements: list[str] = []

    def before(_conn, _cursor, statement, _parameters, _context, _executemany):
        if "daily_bar" in statement.lower():
            statements.append(statement.lower())

    event.listen(engine, "before_cursor_execute", before)
    try:
        resp = client.get("/api/market/summary")
    finally:
        event.remove(engine, "before_cursor_execute", before)

    assert resp.status_code == 200
    assert resp.json()["days"][-1]["value"] == sum(range(1, 41))
    assert statements
    assert len(statements) <= 5
    assert any("group by daily_bar.ticker" in statement for statement in statements)
    for statement in statements:
        assert " limit " in statement or "date" in statement or "group by daily_bar.ticker" in statement


def test_industry_area_is_average_volume_of_the_last_seven_sessions(client, db):
    days = _index_days(8)
    db.add(_symbol("VNINDEX", typ="index"))
    for day in days:
        db.add(_bar("VNINDEX", day, 100_000, volume=50_000))
    db.add(_symbol("AAA"))
    db.add(_symbol("BBB"))
    db.add(_symbol("CCC"))
    db.add(_symbol("EEE", typ="etf"))
    db.add(_symbol("HNX1", board="HNX"))
    db.add(_bar("AAA", days[0], 10, volume=1_000))
    for day in days[-7:]:
        db.add(_bar("AAA", day, 10, volume=10))
        db.add(_bar("EEE", day, 10, volume=3))
    db.add(_bar("BBB", days[-1], 10, volume=4))
    db.add(_bar("CCC", days[-1], 10, volume=7))
    db.add(_bar("HNX1", days[-1], 10, volume=999))
    fetched = datetime(2026, 10, 1)
    db.add(CompanyCache(ticker="AAA", payload={"profile": [{"sector": "Banks"}]}, fetched_at=fetched))
    db.add(CompanyCache(ticker="BBB", payload={"profile": {"sector": "Banks"}}, fetched_at=fetched))
    db.add(CompanyCache(ticker="EEE", payload={"profile": [{"sector": "Funds"}]}, fetched_at=fetched))
    db.commit()

    body = client.get("/api/market/summary").json()
    assert body["industry_sessions"] == 7
    banks = round((10 * 7 + 4) / 7, 2)
    assert body["industries"] == [
        {"name": "Banks", "volume": banks},
        {"name": "Funds", "volume": 3.0},
        {"name": "Other", "volume": 1.0},
    ]


def test_last_stored_bar_follows_a_quote_candle_newer_than_vnindex(client, db):
    days = _index_days(3)
    today = days[-1] + timedelta(days=1)
    db.add(_symbol("VNINDEX", typ="index"))
    db.add(_symbol("AAA"))
    for day in days:
        db.add(_bar("VNINDEX", day, 100_000))
        db.add(_bar("AAA", day, 10))
    db.add(_bar("AAA", today, 12, source="quote"))
    db.commit()

    body = client.get("/api/market/summary").json()
    assert body["as_of"] == today.isoformat()
    assert body["days"][-1]["date"] == days[-1].isoformat()
    assert body["index"]["close"] == 1000.00


def test_today_quote_bars_fill_the_strip_until_the_official_bar(client, db):
    days = _index_days(3)
    today = days[-1] + timedelta(days=1)
    db.add(_symbol("VNINDEX", typ="index"))
    db.add(_symbol("VN30", typ="index"))
    db.add(_symbol("AAA"))
    for day in days:
        db.add(_bar("VNINDEX", day, 100_000, volume=10))
        db.add(_bar("VN30", day, 130_000, volume=10))
        db.add(_bar("AAA", day, 10, volume=4))
    db.add(_bar("VNINDEX", today, 101_000, volume=20, source="quote"))
    db.add(_bar("VN30", today, 131_300, volume=20, source="quote"))
    db.add(_bar("AAA", today, 12, volume=8, source="quote"))
    db.commit()

    body = client.get("/api/market/summary").json()
    assert body["as_of"] == today.isoformat()
    assert body["index"]["close"] == 1010.00
    assert body["index"]["change"] == 10.00
    assert body["vn30"]["close"] == 1313.00
    assert body["vn30"]["change"] == 13.00
    assert body["days"][-1] == {"date": today.isoformat(), "up": 1, "down": 0, "flat": 0, "value": 0}
    assert body["industry_sessions"] == 4
    assert body["industries"] == [{"name": "Other", "volume": round((4 + 4 + 4 + 8) / 4, 2)}]


def test_vn30_change_is_the_same_session_as_the_index(client, db):
    days = _index_days(4)
    db.add(_symbol("VNINDEX", typ="index"))
    db.add(_symbol("VN30", typ="index"))
    for day in days:
        db.add(_bar("VNINDEX", day, 100_000))
    db.add(_bar("VN30", days[-2], 130_000))
    db.add(_bar("VN30", days[-1], 131_000))
    db.add(_bar("VN30", days[0], 90_000))
    db.commit()

    body = client.get("/api/market/summary").json()
    assert body["vn30"]["close"] == 1310.00
    assert body["vn30"]["change"] == 10.00
    assert body["vn30"]["change_pct"] == round(1_000 / 130_000 * 100, 2)
    assert body["vn30"]["closes"] == [900.0, 1300.0, 1310.0]

    for row in db.scalars(select(DailyBar).where(DailyBar.ticker == "VN30", DailyBar.date == days[-1])):
        db.delete(row)
    db.commit()
    missing = client.get("/api/market/summary").json()
    assert missing["vn30"]["close"] is None
    assert missing["vn30"]["change"] is None
    assert missing["vn30"]["closes"] == [900.0, 1300.0]

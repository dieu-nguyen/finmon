from datetime import timedelta

from sqlalchemy import func, select

from app.jobs.pattern_history import choose_examples, pick_examples, picked_examples, run_history_scan, walk_ticker
from app.models import DailyBar, PatternHistoryHit, PatternVideo, ScanHit
from app.patterns.named import FRESH_SESSIONS, LOOKBACK
from app.patterns.windows import Window
from tests.test_named_patterns import _double_bottom, _ohlc
from tests.test_pattern_compare import _symbol


def _extend(ticker: str, window, extra: int, volume: int) -> list[DailyBar]:
    rows = _ohlc(ticker, window)
    for row in rows:
        row.volume = volume
    last = window.dates[-1]
    close = int(window.closes[-1])
    for step in range(1, extra + 1):
        rows.append(
            DailyBar(
                ticker=ticker,
                date=last + timedelta(days=step),
                open=close,
                high=close + 1,
                low=close - 1,
                close=close,
                volume=volume,
                value=0,
                source="dnse",
            )
        )
    return rows


def test_history_walk_keeps_a_past_double_bottom_and_ignores_live_scan_hits(db):
    window = _double_bottom(70, 78, 86)
    db.add(_symbol("AAA"))
    db.add_all(_extend("AAA", window, FRESH_SESSIONS + 5, 1000))
    db.commit()

    found = walk_ticker(list(db.scalars(select(DailyBar).where(DailyBar.ticker == "AAA").order_by(DailyBar.date))), "double_bottom")
    assert found
    assert all(row["state"] in {"forming", "confirmed"} for row in found)

    run = run_history_scan(db, "double_bottom")
    assert run.status == "ok"
    assert run.hit_count >= 1
    stored = db.scalars(select(PatternHistoryHit)).all()
    assert stored
    assert {row.pattern for row in stored} == {"double_bottom"}
    assert db.scalar(select(func.count()).select_from(ScanHit)) == 0


def test_lesson_examples_sort_by_score_then_three_day_volume(client, db):
    high = _double_bottom(70, 78, 86)
    db.add(_symbol("AAA", name="High volume"))
    db.add(_symbol("BBB", name="Low volume"))
    db.add_all(_extend("AAA", high, FRESH_SESSIONS + 8, 5000))
    db.add_all(_extend("BBB", high, FRESH_SESSIONS + 8, 100))
    db.add(
        PatternVideo(
            pattern="double_bottom",
            video_id="vU3wG90nwd4",
            title="Double Bottom Patterns Explained: Know Your Ws in Trading",
            channel="Stopsavingcom",
        )
    )
    db.commit()
    run_history_scan(db, "double_bottom")

    chosen = choose_examples(db, "double_bottom")
    assert [row.ticker for row in chosen] == ["AAA", "BBB"]
    assert chosen[0].score == chosen[1].score
    assert chosen[0].volume_avg > chosen[1].volume_avg
    assert [row.ticker for row in picked_examples(db, "double_bottom")] == ["AAA", "BBB"]

    body = client.get("/api/pattern-lessons/double_bottom").json()
    assert body["pattern"] == "double_bottom"
    assert [row["ticker"] for row in body["examples"]] == ["AAA", "BBB"]
    assert body["examples"][0]["chart_from"] <= body["examples"][0]["window_start"]
    assert body["examples"][0]["chart_to"] >= body["examples"][0]["window_end"]
    assert body["video"]["video_id"] == "vU3wG90nwd4"
    assert LOOKBACK == 90


def test_lesson_examples_keep_one_forming_and_one_confirmed(db):
    forming = _double_bottom(70, 78, 86)
    confirmed = _double_bottom(70, 78, 86)
    closes = list(confirmed.closes)
    closes[88] = 131
    confirmed = Window(
        closes=closes,
        window_start=confirmed.window_start,
        window_end=confirmed.window_end,
        highs=[max(high, close) for high, close in zip(confirmed.highs, closes)],
        lows=list(confirmed.lows),
        dates=list(confirmed.dates),
    )
    db.add(_symbol("AAA", name="Forming"))
    db.add(_symbol("CCC", name="Confirmed"))
    db.add_all(_extend("AAA", forming, FRESH_SESSIONS + 8, 9000))
    db.add_all(_extend("CCC", confirmed, FRESH_SESSIONS + 8, 100))
    db.commit()
    run_history_scan(db, "double_bottom")

    chosen = choose_examples(db, "double_bottom")
    assert [row.state for row in chosen] == ["forming", "confirmed"]
    assert [row.ticker for row in chosen] == ["AAA", "CCC"]
    assert [row.ticker for row in picked_examples(db, "double_bottom")] == ["AAA", "CCC"]


def test_lesson_reads_picked_rows_until_the_next_pick(client, db):
    high = _double_bottom(70, 78, 86)
    db.add(_symbol("AAA", name="Picked"))
    db.add(_symbol("BBB", name="Later"))
    db.add_all(_extend("AAA", high, FRESH_SESSIONS + 8, 100))
    db.commit()
    run_history_scan(db, "double_bottom")
    assert [row.ticker for row in picked_examples(db, "double_bottom")] == ["AAA"]

    db.add_all(_extend("BBB", high, FRESH_SESSIONS + 8, 9000))
    db.commit()
    run = db.scalars(select(PatternHistoryHit).where(PatternHistoryHit.ticker == "AAA")).first()
    db.add(
        PatternHistoryHit(
            run_id=run.run_id,
            pattern="double_bottom",
            ticker="BBB",
            score=1,
            state="forming",
            window_start=run.window_start,
            window_end=run.window_end,
            swings=run.swings,
            shape_key="later",
            volume_avg=9000,
            sessions_after=FRESH_SESSIONS,
            is_picked=False,
        )
    )
    db.commit()

    body = client.get("/api/pattern-lessons/double_bottom").json()
    assert [row["ticker"] for row in body["examples"]] == ["AAA"]

    pick_examples(db, "double_bottom")
    body = client.get("/api/pattern-lessons/double_bottom").json()
    assert [row["ticker"] for row in body["examples"]] == ["AAA", "BBB"]


def test_unknown_pattern_lesson_is_404(client):
    assert client.get("/api/pattern-lessons/not_a_pattern").status_code == 404

# finmon product design

Vietnam equity monitor (HOSE, HNX, UPCOM). Prices from **DNSE OpenAPI**. Company and fundamental data from **Vnstock**. Technical indicators are computed locally from daily OHLCV. A paper book can fill a buy or sell at last stored price. Not a broker, not a live trading terminal, not realtime Level-2.

Audience: one operator (you). Single-user is enough for v1.

## Where to read

- This file is the current product.
- Build specs: `docs/backfill-workflow.md`, `docs/market-list.md`, `docs/pattern-compare.md`, `docs/paper-trade.md`.
- Decisions: 0001. History backfill is its own process (`docs/adr/0001-backfill-process.md`); 0002. The market screen is one page of one type (`docs/adr/0002-market-list-page.md`); 0003. Indicators are calculated when the chart asks (`docs/adr/0003-indicators-on-read.md`); 0004. HCX names are corporate bonds (`docs/adr/0004-hcx-bonds.md`); 0005. Pattern compare runs after the official bar (`docs/adr/0005-pattern-compare-job.md`; the after-backfill schedule is superseded by 0007); 0006. Named patterns are their own scan kind (`docs/adr/0006-named-pattern-scan.md`); 0007. Both pattern scans are manual (`docs/adr/0007-manual-pattern-scans.md`); 0008. Named scan results are one combined list (`docs/adr/0008-mixed-scan-results.md`); 0009. The named-pattern catalog (`docs/adr/0009-named-pattern-catalog.md`); 0010. Each scan section opens with its summary (`docs/adr/0010-scans-page-layout.md`); 0011. The market page reads the latest two bars by index (`docs/adr/0011-latest-two-bars.md`); 0012. A market scan returns before scoring finishes (`docs/adr/0012-scan-off-request.md`); 0013. Mock trades fill at last stored price (`docs/adr/0013-mock-paper-trade.md`); 0014. A market strip is pinned on every page (`docs/adr/0014-market-strip.md`); 0015. A unit failure is logged, saved, and left inside the run (`docs/adr/0015-job-failures-stay-isolated.md`); 0016. Today's session candle comes from the latest trade (`docs/adr/0016-session-quote-from-latest-trade.md`); 0017. The UI follows the Stitch design system (`docs/adr/0017-stitch-design-system.md`); 0018. Each pattern has an education page (`docs/adr/0018-pattern-education-page.md`).
- `docs/design-system.md` is the written Stitch token list. `docs/market-api-research.md` stays supporting material.

---

## 1. Purpose

See the market, mark your own thinking on it, get told when price hits a level you chose, and when you ask, see which names look like a reference you picked. When you ask, scan selected named patterns on one ticker or across the market. When you put a buy or sell, fill it on a paper book and see the win or lose.

Success looks like:

- After the session, you can open any listed stock or ETF, see a daily chart, and it matches DNSE history.
- You can draw and write on that chart, plus keep a longer note beside it; those survive refresh.
- When last price crosses an alert you set, Telegram gets a message on that 30-minute poll, while the API is up in session.
- You press Scan on Scans for one saved look-alike pattern. You open a short hit list, not the catalog. Backfill does not start that scan, and the 30-minute poll does not either.
- You trigger a named-pattern scan. On a ticker the control is the Scan tab, after Company, Note, Alert, and Trade. On Scans you pick patterns and either all eligible tickers or a subset. Both runs are stored. Opening either screen shows one combined named-result list and does not scan again. A selected match is drawn on that ticker's chart. Lookback is 90 sessions, except cup and handle at 180. The last swing or the confirming close is inside the last 10 trading sessions. A hit opens that ticker's chart.
- You fill a buy or sell on Trade at last stored price, or from the symbol Trade tab on that chart. Cash, the lot, and P&L update. This is not an order at DNSE.

The first three bullets are **v1**. Look-alike is **v1.1**. Named patterns are the next scan kind. They are built. Paper trade is built.

Out of scope for this product:

- Order placement at a broker, portfolio brokerage sync, DNSE WebSocket live board.
- Selling or republishing exchange data.
- Auto-trading from patterns.
- Intraday indicator engine (daily bars only).

---

## 2. What you see (product surfaces)

UX is the first principle for every screen: performance and convenience. First paint is a small set. Search and filters narrow the request. Stocks, fund certificates, and indices stay in separate lists.

A strip is shell chrome, pinned above every page. It shows VN-Index, HOSE breadth, and HOSE trading value for 30 trading sessions taken from VNINDEX. The fourth cell is an area chart of industry by average trading volume over the last 7 of those sessions. Detail: `docs/adr/0014-market-strip.md`.

### 2.1 Market

Three lists: **Stocks | Funds | Indices**. Default is Stocks. Funds are `type=etf`. Indices are `type=index`. Bonds are `type=bond` and are not a market segment in this version. HCX stays the board code on those rows. It is not a stock board.

On Stocks, the board control is All, HOSE, HNX, UPCOM. UPCOM includes a stored board of UPX.

The table is 50 rows, ordered by ticker. Search replaces the page (cap 50): exact ticker, then ticker prefix, then name. A slower wider response must not replace a narrower one. The watchlist checkbox filters inside the current segment. Opening a row loads the chart.

Detail: `docs/market-list.md`.

### 2.2 Chart (daily)

- Candles come from `daily_bar` only. The symbol chart chooses a range and a bar size. Range is trading-calendar months back from the newest stored bar: 12, 15, 18, 21, and 24 months, then one-year steps through 10 years. 12 months is labeled 1 year and is the default. 24 months is 2 years. Week is one bar per Monday–Friday trading week in Asia/Ho_Chi_Minh. Month is one bar per calendar month there. Open is the first session, high and low are the extremes, close is the last session, and volume is the sum. A shorter history shows the bars that exist.
- Indicators are calculated when the chart asks, on that same range and bar size, and they are not stored: sma, ema, rsi, macd, bollinger, atr, volume_ma. The chart today shows SMA 20. The others exist on the API. Parameters stay editable. Not fetched from a TA vendor.
- Price scale: **đồng**, one convention everywhere.
- Vietnam session context on the axis (calendar dates, skip non-trading days). Show reference / ceiling / floor when DNSE provides them on the quote.

Detail for the window alignment: `docs/market-list.md`.

### 2.3 Your analytics

Three separate objects, all owned by you, keyed by symbol (and optionally by time on the chart):

| Object | Where it lives | What it is |
| --- | --- | --- |
| **Drawing** | On the chart | Trend line, horizontal, rectangle, Fibonacci, text label at a bar. Anchored to price + date, not to pixels. |
| **Chart note** | On the chart | Short pin on a candle (e.g. “break 61.9”). |
| **Page note** | Side panel, not on the candles | Longer markdown: thesis, risks, links. One current note per symbol, with history of edits. |

Drawings and chart notes must re-attach after new bars arrive (anchor = trading date + price). If a split/adjust changes the series, v1 keeps raw DNSE close; you accept that old drawings may look wrong on adjusted history until we add an adjust policy later.

### 2.4 Company panel (on demand)

Loaded when you open a symbol, not on the market list.

One JSON document per ticker from Vnstock (profile, statements, ratios), cached 24 hours. No statement warehouse. Failure of Vnstock must not blank the chart.

### 2.5 Alerts

You set: symbol, condition, channel.

v1 conditions:

- Last price **≥** or **≤** a price you type.
- Optional: only once vs repeat each day while still true.

Delivery: **Telegram** (bot message: ticker, board, last, condition, time ICT).

Evaluation: the 30-minute watchlist poll, while the API is up in session, including the 15:00 run. There is no second pass at 16:30.

Pattern compare sends its own Telegram message from the scan job. That is not a price alert.

### 2.6 Pattern compare (v1.1)

Accepted. The screen does not score the catalog.

You press Scan on the Scans page for one saved look-alike pattern. It does not run after backfill, when the page opens, or on the 30-minute poll. There is no pattern multi-select and no ticker subset for look-alike.

Look-alike uses the last 90 trading-day closes, min-max normalized, Pearson correlation, floor 0.85, top 20. The reference ticker is excluded.

Universe: listed stock and ETF on HOSE, HNX, and UPCOM (stored UPX counts as UPCOM). Skip bonds, indices, HCX, flat windows, and windows whose newest bar is still `source=quote`.

The screen is **Scans**: a short hit list. A hit opens two charts side by side for those 90 sessions. A successful run sends one Telegram message. A failed run keeps the previous hits and sends no hit-list message.

Named patterns sit beside look-alike and are manual. They do not run on the backfill hook or the 30-minute poll, and opening a symbol does not score them. You trigger a run from a searchable multi-select of the catalog: doubles, head and shoulders, triples, flags, pennants, triangles, cup and handle, rectangle, rounding bottom and top, wedges, channels, and the broadening formation. On a ticker, that control is the Scan tab of the side panel, after Company, Note, Alert, and Trade. It is not above the chart. Scan scores only the selected patterns for that ticker. The combined pairs for that ticker are shown when you open the tab, and opening the tab does not scan. A selected match is drawn on the daily chart: swing points and the neckline, anchored to date and price. A double bottom or double top also draws the full W or M, a line through the bottoms, a line through the tops, and a trend line into the pattern. The highest score is selected by default. A symbol opened from a market hit keeps that hit's marks until you select another result on the Scan tab. On Scans, Scan scores only the selected patterns for all eligible tickers, or for a subset you pick. Both runs are stored, including the patterns, the ticker scope, and on a new run the tickers it compared. Reopening Scans or the symbol Scan tab shows one combined list: for each symbol and pattern, the latest ok run that covered that pair. A run covers a pair only when it selected that pattern and covered that symbol. A hit still inside the last 10 of that symbol's sessions stays. A miss removes only that pair, and an older hit does not remain. A later scan that did not select the pattern leaves the pair alone. A hit more than 10 sessions behind that symbol's newest bar stays stored and is hidden. Look-alike stays on its own latest ok run. Scans opens with one summary band: a Named patterns panel charts those same visible hits as grouped bars for forming and confirmed, using the catalog English names, ordered by teaching rank, highest first, and a Look-alike panel summarizes the latest look-alike result (how many symbols matched, and the score spread or the top of the list) without forming or confirmed. A symbol that matches two patterns counts in both named groups, the same pattern on one symbol counts once, and a pattern with no visible hit is left out, so the named panel is an empty state when there is nothing to chart. Search does not change either panel. Named patterns is one section under the band: the hits are the body, 20 to a page, ordered by run id descending, then score, then ticker, and the scan control (Patterns, ticker scope, and Scan) sits on one row inside that section. Search applies an optional pattern and ticker filter. An empty filter shows every current match. Look-alike uses that same section: its hits are the body, and the reference ticker and Scan sit on one row inside it. Decision: `docs/adr/0008-mixed-scan-results.md`. The rule reads the last 90 sessions of daily high, low, and close, marks swing highs and lows, and tests the last swings. Those 90 sessions are how far back the current pattern may start. Cup and handle reads 180 sessions. The cup from left lip to right lip spans at least 90 sessions. Freshness is the last 10 trading sessions, about two calendar weeks. A pattern from last week still matches. One that ended about a month ago, including a stretch that sits only in the middle of the 90, does not. The next run you trigger reads the stored bars. A swing is a strict extreme over five bars on each side. Inside the last five sessions the right side uses only the bars that exist. The pair must sit within 3% of the higher price. The head must clear the higher shoulder by at least 3%, or sit at least 3% below the lower shoulder for the inverse. The score runs from 0 to 1. The floor is 0.70. The market scan keeps at most 20 hits per pattern. A hit stores the ticker, the date window, the score, and the swing dates and prices. The list shows forming or confirmed. Forming is still inside those 10 sessions and has not left the neckline. Confirmed means the neckline break is inside those 10 sessions. The chart draws those points and the neckline on that ticker. The one-ticker check uses the same rule and keeps at most one hit per pattern. It sends no Telegram. A successful market run you triggered sends one Telegram message. There is no reference ticker. Pearson is not used. The Patterns page introduces the catalog. Favorites pin to the top. The score on each card is a teaching rank. Scan on that page is enabled for every pattern the detector implements.

Rules, shapes, and a weekly schedule are reserved. They are not in this slice.

Detail: `docs/pattern-compare.md`.

### 2.7 Trade (paper)

One paper account. Starting cash is 1,000,000,000 đồng. A buy or sell fills immediately at last stored price: quote last when present, otherwise the newest daily close. Stocks and ETFs only. No short. No fee.

The screen is **Trade**, after Market. First paint is cash, equity, unrealized, realized, and total P&L. The command is ticker, Buy or Sell, whole-share quantity, Fill. Typing a ticker looks up that one last. Positions follow. Fills are the latest 20, with Range (All, Today, 7d, 30d), Symbol, and Win/Lose. The catalog is not loaded. Reset restores starting cash.

The symbol rail **Trade** tab fills the open ticker at the same last. Opening that tab loads the book; opening the symbol does not. Scan stays last.

Unrealized is mark-to-market on remaining cost. Realized is booked on a sell. Total P&L is equity minus starting cash.

Decision: `docs/adr/0013-mock-paper-trade.md`. Detail: `docs/paper-trade.md`.

---

## 3. Pattern types

Look-alike is the method the job scores for a reference ticker. Named patterns sit beside it and are built. You select the patterns to scan, and you trigger the run. Rule patterns, shape patterns, and a weekly schedule stay reserved.

### 3.1 Look-alike

Pick a reference symbol. Compare its last 90 daily closes to other listed stocks and ETFs. The score is Pearson correlation after min-max normalization. Keep the top 20 at or above 0.85. The reference is not in the list. This is not fundamental similarity. The screen and the job are in section 2.6.

### 3.2 Named patterns

Built.

You select patterns from the catalog and trigger the scan. The market run tests those rules on each ticker in scope: all eligible names, or a subset. The one-ticker run tests them on that ticker only. Both runs are stored. Opening a page shows the combined named-result list and does not score. For each symbol and pattern, the latest ok run that covered that pair wins. A miss removes only that pair. A hit more than 10 sessions behind that symbol's newest bar stays stored and is hidden. Look-alike stays separate. On Scans, named patterns and look-alike are separate sections. Each opens with its summary chart, then the scan control, then the hits, 20 to a page in run-id order. The named chart is grouped bars for forming and confirmed, ordered by teaching rank, highest first, and it follows that section's right-edge session count only. Look-alike's chart follows its own right-edge count. A symbol in two patterns counts in both groups, the same pattern on one symbol counts once, and a pattern with no hit in that window is omitted. Pattern, ticker, and state narrow the named match list only. Decision: `docs/adr/0008-mixed-scan-results.md`. Lookback is 90 sessions, except cup and handle, which reads 180. The last swing or the confirming close falls in the last 10 trading sessions. A swing uses five bars on the left and up to five on the right. The pair sits within 3% of the higher price. The head clears the higher shoulder by at least 3% (inverse: at least 3% below the lower shoulder). The score runs from 0 to 1 with a floor of 0.70. The market scan keeps at most 20 hits per pattern. It does not use a reference ticker or Pearson. The catalog is the patterns in `docs/pattern-compare.md`: the original four, plus triples, flags, pennants, triangles, cup and handle, rectangle, rounding bottom and top, wedges, channels, and broadening. A hit is forming or confirmed. The one-ticker check lives on the Scan tab and draws the selected match on that ticker. It keeps at most one hit per pattern and sends no Telegram. The Patterns page introduces the catalog. Favorites pin to the top. The score on each card is a teaching rank. Scan on that page is enabled for every implemented pattern and starts the same market scan for that one pattern on all eligible tickers.

Detail: `docs/pattern-compare.md`.

### 3.3 Reserved

- **Rule**: an AND of clauses on the daily series (close vs a moving average, range, volume). A later job may compute those indicators inside the run and store matches only, not every indicator point.
- **Shape**: a template series of length ≤ 90, drawn or taken from a date range on a symbol.
- **Weekly** schedule.

### 3.4 Later (not this product yet)

- DTW / more shape families
- Intraday patterns
- News/sentiment

---

## 4. Data & cadence

| Data | Source | When |
| --- | --- | --- |
| Instrument list and daily OHLCV | DNSE, written by the backfill process | `start.sh` launches that process: catch-up, then weekdays at 16:30 ICT. Writes `daily_bar.source=dnse` |
| Watchlist last price and today's forming candle | DNSE quote, 30-minute poll inside the API | Weekdays in session. Updates `quote_snapshot` and today's candle `source=quote` until the after-close backfill replaces that bar |
| Indices | Same writers as prices | Same as prices |
| Company | Vnstock | On demand. One JSON document per ticker, 24h cache. No statement warehouse |
| Indicators | Local from `daily_bar` | When the chart asks, on that candle window. Not stored |
| Price-alert Telegram | Bot API | When an alert fires on the 30-minute poll |
| Pattern Telegram | Bot API | One message from a successful look-alike run, and one message from a successful named market run you triggered. The one-ticker check sends none |

The API has no 16:30 history job.

Detail: `docs/backfill-workflow.md`.

DNSE WebSocket is **not** used.

Fallback: none. If DNSE fails, jobs retry with backoff and the UI shows stale-as-of. Do not silently mix CafeF/VPS into the same bars.

Vnstock rate limit (community **60 req/min**): the company panel is on demand and cached. The scanner does not call Vnstock.

---

## 5. Architecture

Small units, each with one job:

```
[DNSE client] --> [backfill process] --> [market store]
[DNSE client] --> [30-min quote poll] --> [market store]
[Vnstock client] --> [company cache]        ^
                                            |
[indicator lib] reads market store when the chart asks
[annotation store]  drawings / notes
[alert engine] reads market store + alert rules --> [Telegram]
[pattern job] when you press Scan --> [scan hits] --> [Telegram]
[paper book] fill at last stored price --> cash, lots, P&L
[web app] reads all stores; writes annotations, alerts, patterns, watchlist, paper fills
```

- **DNSE client**: auth (API key/secret), REST only, rate-limit headers, paging.
- **Vnstock client**: isolated so a Vnstock outage cannot block ingest.
- **Backfill process**: started by `start.sh`. Catch-up, then weekdays at 16:30 ICT. Official bars (`source=dnse`) only. Not inside the API.
- **Market store**: symbols, daily bars, last quote snapshot, ingest watermarks.
- **Annotation store**: drawings, chart notes, page notes.
- **Alert engine**: load rules, compare to last price, write delivery log, call Telegram once per fire. The 30-minute poll only.
- **Pattern job**: no DNSE call. Look-alike and named patterns both run only when you trigger them. Neither runs after backfill and neither runs on the 30-minute poll. Look-alike is still 90 closes, and one Telegram message when that run succeeds. A market run and a one-ticker check both store hits. Named screens read one combined list. The market run sends one Telegram message. The one-ticker check sends none.
- **Paper book**: one account. A buy or sell fills at last stored price. No DNSE call. Reset restores starting cash.
- **API scheduler**: 30-minute watchlist poll, weekdays in session (ICT), including 15:00. No 16:30 history job. Skip Saturday and Sunday; skip VN holidays when a holiday list exists.
- **Web app**: market list, chart and drawings (Apache ECharts), notes, price alerts, Scans, Trade.
- **Store**: MySQL 8.

Compute chart indicators in the app (or a pure function module), not in SQL, and not as stored series.

---

## 6. Data model (logical)

- `symbol`: ticker, name, board, type (stock/etf/index/bond/futures), listed flag. HCX rows are `type=bond`. The board code stays HCX.
- `daily_bar`: ticker, date, open, high, low, close, volume, value. `source=dnse` is the official bar. `source=quote` is today's forming candle until the after-close backfill replaces it.
- `quote_snapshot`: ticker, last, ref, ceiling, floor, time, source
- `watchlist_item`: ticker, position
- `drawing`: id, ticker, tool, points[] (date, price), style, created_at
- `chart_note`: id, ticker, date, price, text
- `page_note`: ticker, body, updated_at (+ `page_note_revision` optional)
- `price_alert`: ticker, op (gte/lte), price, once|repeat, enabled, last_fired_at
- `alert_delivery`: alert_id, sent_at, telegram_ok, payload
- `pattern_def`: name, kind (`lookalike` built; `named` is the manual scan kind; `rule` and `shape` reserved), spec JSON, schedule (`daily` for look-alike; `weekly` and `both` reserved), enabled. Look-alike stores reference, minimum score, and top K.
- `scan_run`: id, started_at, finished_at, status. A named run also stores the patterns and the ticker scope that were requested. A new named run stores the tickers it compared.
- `scan_hit`: run_id, ticker, pattern_id, score, window_start, window_end. A named-pattern hit also stores the swing dates and prices, and forming or confirmed. The market scan and the one-ticker check both write these rows. The screens share one combined list.
- `paper_account`: id 1, cash, starting_cash. Starting cash is 1,000,000,000 đồng.
- `paper_position`: ticker, quantity, cost_basis
- `paper_fill`: id, ticker, side, quantity, price, realized_pnl, cash_after, created_at. The screen shows the latest 20.

Prices stored as integer **đồng** (or decimal with fixed scale). Never mix nghìn.

---

## 7. Error handling

- DNSE 429: honor `X-RateLimit-*`, sleep, resume; do not drop the day’s ingest without a failed `scan_run` / ingest watermark.
- DNSE missing symbol: keep the symbol row, chart shows “no bars”.
- Vnstock error: company panel “unavailable”; chart still works.
- Telegram fail on a price alert: keep the alert unsent, retry next cycle; do not flip `last_fired_at` until send succeeds (for `once` alerts).
- Pattern job failure: mark that run failed, keep the previous hits visible with their as-of date, and send no hit-list message.
- Paper fill: unknown ticker 404; no last, not tradeable, insufficient cash, or insufficient shares 400. The book does not change.

---

## 8. Testing

- DNSE client: recorded fixtures (no live keys in CI).
- Indicator functions: golden values on a fixed series. The series returned with a chart matches that candle window.
- Alert engine: price 100, alert ≥ 100 fires; 99.99 does not; `once` does not double-send.
- Look-alike: two identical normalized series score about 1. The reference ticker is not in its own hits. A window whose newest bar is `source=quote` is not scored.
- Named patterns: a fresh double bottom matches; the same shape ending 30 sessions ago does not. A clear head and shoulders matches; a flat three-high does not. Each later pattern has a clear example that matches and a shape that is too old or too flat that does not. Cup and handle uses 180 sessions. The one-ticker check and the market scan agree. Both screens then read one combined list: the latest covering run per symbol and pattern, with a hit more than 10 sessions behind that symbol's newest bar hidden. A named scan does not run unless you trigger it, and both triggered runs are stored. See `docs/pattern-compare.md`.
- UI: a market page of 50, chart load, save drawing, save page note, create alert (browser or component tests).
- Paper book: empty account is 1,000,000,000 cash and P&L 0. A buy at last close takes cash and opens a lot. Quote last wins over close. A later last moves unrealized. A sell books realized. Insufficient cash or shares is rejected. Reset restores starting cash. See `docs/paper-trade.md`.

---

## 9. Delivery order

**v1 — view + think + price ping**

1. History backfill as its own process, plus the 30-minute watchlist poll and the quote candle
2. Market list (Stocks | Funds | Indices, 50 rows) and a daily chart with indicators on that window
3. Drawings, chart notes, page notes
4. Price alerts → Telegram
5. Company tab (on demand, 24h cache)

**v1.1 — look-alike**

6. Scan on the Scans page, hit list, side-by-side charts for those 90 sessions, one Telegram message. Not after backfill

**Named patterns**

7. Manual scans on the same hit tables. Kind `named`. The catalog in `docs/pattern-compare.md`, chosen from a multi-select. Market ticker scope is all eligible names or a subset. Lookback is 90 sessions, except cup and handle at 180. Freshness is the last 10 trading sessions, on the market scan and from a ticker. Swing width is five bars. Pair tolerance and head prominence are 3%. Floor 0.70. At most 20 market-scan hits per pattern, and at most one hit per pattern on a ticker. Both triggered runs are stored. Scans and the symbol Scan tab read one combined list, the latest result for each symbol and pattern. The list shows forming or confirmed, and the run id. The chart draws the swings and the boundary on that ticker.

**Paper trade**

8. Trade page and the symbol Trade tab, one paper account, fill at last stored price, mark-to-market P&L. Decision: `docs/adr/0013-mock-paper-trade.md`.

**Reserved**

- Rule patterns, shape templates, weekly schedule
- A bond browser

**Not in this product**

- DNSE WebSocket
- Second price vendor
- Adjusted-price series

---

## 10. Defaults (locked unless you change them)

- Timezone: `Asia/Ho_Chi_Minh`
- Prices: backfill process (catch-up, then weekdays at 16:30 ICT). API watchlist poll every 30 minutes in session. No API history job at 16:30.
- Official bars: `source=dnse`. Session candle: `source=quote` until that after-close pass.
- Market list: one segment, 50 rows, ordered by ticker. Search replaces the page.
- Indicators: daily only, computed on the chart's from/to window, not stored. The chart shows SMA 20.
- Pattern window (look-alike): 90 trading-day closes, Pearson on min-max, floor 0.85, top 20, reference excluded
- Named patterns: manual. 90 sessions of lookback for the current pattern, except cup and handle at 180 sessions with the cup spanning at least 90. Freshness is the last 10 trading sessions, on the market scan and the one-ticker check. A swing is five bars on the left and up to five on the right. The pair and the head use a 3% band. The score runs from 0 to 1 with a floor of 0.70. The market scan keeps at most 20 hits per selected pattern. The one-ticker check keeps at most one hit per selected pattern. Both triggered runs are stored. Scans and the symbol Scan tab read one combined list: the latest covering run per symbol and pattern, and a stored hit hidden when it is more than 10 sessions behind that symbol's newest bar. The one-ticker check is the Scan tab, and the selected match is drawn on the chart. Look-alike is manual too, and stays on its own latest ok run: Scan on the Scans page, not after backfill.
- Alerts: Telegram on last-price rules. Pattern Telegram is a separate message from the scan job.
- Paper trade: one account, starting cash 1,000,000,000 đồng, fill at quote last or newest close, stocks and ETFs, no short, no fee, latest 20 fills. Fills filter by ICT range, one symbol, and win or lose. Trade is the screen. Reset restores starting cash.
- Single user, no public market data API
- Language of UI: English labels OK; tickers and company names as returned (Vietnamese)

---

## 11. What this document is not

This file is the product as it stands. The slice docs are the build specs. The ADRs are the decision records. Both are listed under Where to read.

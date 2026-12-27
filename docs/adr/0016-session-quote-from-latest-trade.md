# 0016. Today's session candle comes from the latest trade

Status: accepted (quote-clock process superseded by `docs/adr/0022-cron-dispatcher-jobs.md`; trade/latest rules still apply in v2)
Date: 2026-12-18

## Context

The session quote job was calling three DNSE endpoints per stock: `/price/{ticker}/trades/latest`, `/price/{ticker}/quotes/latest`, and `/price/{ticker}/secdef`. The quote response is the order book and does not carry last price, volume, open, high, or low. The security-definition call is rate-limited and is not needed for the board. A failed call was stored as last price 0, and the board compared that snapshot with today's forming close, so a real move read as 0%.

`/price/ohlc` does not return today's bar during the session. The 16:30 backfill still writes the official bar after the close.

## Decision

For a stock, the session job calls only `GET /price/{ticker}/trades/latest`. It reads the main-board trade: `matchPrice`, `totalVolumeTraded`, `openPrice`, `highestPrice`, `lowestPrice`, and `time`. Volume is stored as `totalVolumeTraded * 10`, matching the OHLC unit.

A trade whose time is not today is dropped, the same as no response. Last price is then the previous session's close, and volume is 0. A failed HTTP call writes nothing for that ticker, so it cannot replace a stored price with 0 or with yesterday's close.

The job writes `quote_snapshot.last` and today's `daily_bar` row with `source=quote`: open, high, low, close, and volume from that result. A later pass keeps the higher high and the lower low, and replaces close and volume. A `source=dnse` bar for today is left unchanged. Reference, ceiling, and floor are not fetched.

Change is today's last price against the previous session's close. If there is no trade today, last equals that close and the change is 0%. The row shows the newest bar's volume. The market list sorts pinned names first, then that newest bar's volume, then ticker. Named scan results put pinned names first, then sort by the average volume of each hit ticker's 3 newest stored bars, descending, then ticker. The scan row still shows the newest bar's volume. That average is read only for the hit tickers, and it is not stored.

Indexes still use `/price/ohlc` for the session day, because the trade endpoint is empty for an index. The poll starts with VNINDEX and VN30. If an index call fails, or DNSE returns no bar for today, that index is retried up to 3 times with a short wait. After the full pass, every ticker that still failed is tried once more. A name-resolution failure stops the pass, so an offline machine does not walk the rest of the list. The 16:30 backfill is unchanged.

## Consequences

One trade call per stock replaces the three-call quote. The board can show today's open, high, low, close, and volume before the official bar exists. Build spec stays the session poll in the API process.

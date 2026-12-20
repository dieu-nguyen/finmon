# 0002. The market screen is one page of one type

Status: accepted
Date: 2026-09-28

The list order is pinned watchlist symbols first, then newest-bar volume descending, then ticker. A search still puts the exact ticker and the prefix matches ahead of that order. Each row shows industry and market cap from the stored company cache, and the same pin is on the symbol page.

Latest volume is the volume on each ticker's newest bar. That read is one grouped pass over `uq_daily_bar_ticker_date` (max date per ticker), then the volume of that bar. It is not a dependent subquery in `ORDER BY`, and it is not an index on `daily_bar.volume`. A volume index orders every historical bar. The list needs one volume per symbol. Sorting a few thousand symbols after that lookup is cheap. A later sort column should be a value stored once per symbol, not another subquery into bar history. The two newest bars are still read only for the rows on the page (`docs/adr/0011-latest-two-bars.md`).

## Context

The symbol catalog is a few thousand rows. Painting every symbol, and mixing stocks, funds, and indices in one table, is slow and easy to misread. A late response for the full catalog was painting over a search.

## Decision

The market screen shows one page of one type (stocks, funds, or indices), 50 rows. Search replaces that page. A late full-catalog response must not paint over it. Bonds are not in this list.

## Consequences

First paint is a small set. Stocks, funds, and indices stay in separate lists. Search and the watchlist checkbox narrow the request. Build spec: `docs/market-list.md`.

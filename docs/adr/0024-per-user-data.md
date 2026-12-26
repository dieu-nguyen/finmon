# 0024. Per-user data with additive schema

Status: accepted
Date: 2026-12-27

## Context

Market tables (`daily_bar`, `quote_snapshot`, `symbol`, `company_cache`, global `scan_run` for named patterns, `pattern_history_*`) are shared. Personal data today is global in single-user tables.

## Decision

Do not change existing market table columns. Add auth, admin, plan, job, and subscription tables. Add nullable `user_id` to `price_alert`, `drawing`, `chart_note`, and `pattern_def` (look-alike only; NULL `user_id` on named defs stays global catalog).

Replace `watchlist_item` and `page_note` usage with `user_watchlist_item`, `user_page_note`, and `user_page_note_revision` because ticker-only primary keys cannot scope multiple users.

`user_pattern_favorite` stores pattern education favorites per user (v1 used localStorage).

`user_telegram` binds Telegram chat per user via bot `/start` with a link token.

Migrate v1 watchlist, notes, alerts, drawings, and look-alike defs to the admin user; leave old rows in place but unused.

## Consequences

Queries for personal data always filter by `user_id`. Market list pins use `user_watchlist_item` instead of `watchlist_item`.
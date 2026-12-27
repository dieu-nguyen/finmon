# 0026. Pattern Telegram subscriptions

Status: accepted
Date: 2026-12-27

## Context

v1 sends pattern scan Telegram messages to a single owner chat. v2 has multiple users and per-user Telegram links.

## Decision

After each successful `eod_scan`, evaluate `pattern_subscription` rows per user: optional named pattern id and optional ticker filter. Send Telegram only to users with a linked `user_telegram` chat when a hit matches their subscription.

Price alerts remain separate and evaluate on quote slots.

Users manage subscriptions on a Settings page. Default is no subscription.

## Consequences

Daily named scan results are global in `scan_hit`; subscription delivery filters per user. No default broadcast of pattern hits.
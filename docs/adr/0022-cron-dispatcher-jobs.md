# 0022. Scheduled work runs through a one-minute cron dispatcher

Status: accepted
Date: 2026-12-27

## Context

v1 uses a quote-clock daemon inside the API lifespan, a `--follow` backfill process, a weekly company-profile follower, and background threads for market scans after HTTP accept (`docs/adr/0012-scan-off-request.md`). Hostinger cannot run those always-on patterns reliably.

## Decision

One Hostinger Node.js script cron runs every minute and executes `dist/cron.js`. The dispatcher converts schedules to ICT, takes a MySQL `GET_LOCK` per job, and runs at most one long job per tick with a 25-minute budget.

Jobs:
- `quote` on weekday slots 09:00–15:00 ICT every 30 minutes, then alert evaluation
- `eod_bars` from 16:30 ICT, resumable via `bar_sync`
- `eod_scan` after bars for the session date complete: named market scan, all enabled user look-alikes on shared windows, then pattern subscription Telegram
- `company_profile` weekly, resumable

Each run writes `job_run`. Admin retry and first run of a new look-alike insert `job_request` for the next tick. Saving a look-alike stores an `accepted` `scan_run` and the queued request carries its run id, so the Scans page polls that run as before. There is no public `/api/cron` URL; the script runs inside the hosting account.

Each tick is a fresh process: it closes its MySQL pool and exits, or ticks pile up. Scan windows rank only a calendar span that holds the needed sessions plus holiday room; a ticker with fewer sessions in that span reads its newest bars by index. Ranking full history takes minutes on the bar table and does not fit a tick.

The symbol page one-ticker named check stays on request and scores inline: one window, the selected patterns, milliseconds.

`eod_scan` replaces manual named scan triggers and supersedes scan-off-request for market-wide named scans.

## Consequences

Supersedes automatic scheduling assumptions in `docs/adr/0001-backfill-process.md` and `docs/adr/0007-manual-pattern-scans.md` for EOD and daily scans. `docs/adr/0012-scan-off-request.md` is superseded for market scans. Build spec: `docs/finmon-v2-architecture.md`.
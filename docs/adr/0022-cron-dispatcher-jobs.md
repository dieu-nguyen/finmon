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

Each run writes `job_run`. Admin retry and first run of a new look-alike insert `job_request` for the next tick. There is no public `/api/cron` URL; the script runs inside the hosting account.

`eod_scan` replaces manual named scan triggers and supersedes scan-off-request for market-wide named scans.

## Consequences

Supersedes automatic scheduling assumptions in `docs/adr/0001-backfill-process.md` and `docs/adr/0007-manual-pattern-scans.md` for EOD and daily scans. `docs/adr/0012-scan-off-request.md` is superseded for market scans. Symbol one-ticker checks may still run on request if kept. Build spec: `docs/finmon-v2-architecture.md`.
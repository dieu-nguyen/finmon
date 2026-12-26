# finmon v2 architecture

Target deployment: Hostinger Web Hosting or Web Apps Hosting (Node.js Web App, Fastify preset, Node 22).

## Repository layout

- `finmon-v2/` — production application (TypeScript)
- `backend/`, `frontend/` — v1 until cutover

## Runtime

One process: `node dist/server.js` serves static files from `dist/web` and JSON under `/api`. A separate entry `dist/cron.js` runs from Hostinger cron every minute; it shares code with the server but does not listen on a port.

## Data

MySQL 8, same database as v1. Market data tables are unchanged. Additive tables and `user_id` columns for personal data (see `docs/adr/0024-per-user-data.md`).

## External systems

| System | Use |
| --- | --- |
| DNSE OpenAPI | Symbols, session quotes, OHLC, official daily bars |
| VietCap IQ HTTP | Company profile, statements, ratios |
| Telegram Bot API | User-linked alerts and pattern subscriptions (webhook) |
| Google OAuth | Sign-in |
| SMTP | Forgot-password email |

## Jobs (ICT, weekday unless noted)

| Job | When | Notes |
| --- | --- | --- |
| `quote` | 09:00–15:00 every 30 min | Then `evaluate_alerts` |
| `eod_bars` | From 16:30 | Resumable; uses `bar_sync` |
| `eod_scan` | After bars done for session date | Named scan, user look-alikes, subscription Telegram |
| `company_profile` | Weekly | HOSE overview refresh via VietCap |

`job_run` records every execution. `job_request` queues admin retry and first look-alike run.

## Auth and authorization

Better Auth session cookies. Role `admin` for `/api/admin/*`. Feature flags gate nav and matching APIs. Per-user scoping on alerts, notes, drawings, watchlist, look-alike defs, favorites, subscriptions.

## Hostinger constraints

- HTTP request timeout 120 s — no long work in API handlers; queue via `job_request`
- Cron script max 30 min — jobs budget 25 min and resume on next tick
- No inbound WebSockets — Telegram webhook only
- MySQL per-database size 3 GB (current ~876 MB)
- MySQL max query time 120 s on Unlimited — chunk large reads for scan windows

## Decisions index

ADR 0020–0026 under `docs/adr/`.

## Hostinger deploy checklist

1. Create a Web App (Fastify backend + Vite frontend) on Node 22 LTS.
2. Set environment variables from production `.env` (`DATABASE_URL`, `BETTER_AUTH_*`, `ADMIN_EMAIL`, DNSE, Telegram, Google, SMTP).
3. Build command: `cd finmon-v2 && npm ci && npm run build`.
4. Start command: `node --env-file=../config/.env dist/server.js` (adjust paths to the deployed tree).
5. Run `npm run db:migrate` once against production MySQL (additive only).
6. Register the first user with `ADMIN_EMAIL`, then `npm run db:seed` to attach v1 personal rows and default flags.
7. Add cron `* * * * *` (UTC): `node --env-file=.../config/.env .../dist/cron.js` (≤255 chars, no `%`).
8. Set Telegram `setWebhook` to `https://<domain>/api/telegram/webhook` with `TELEGRAM_WEBHOOK_SECRET`.
9. Confirm `/api/health` and sign-in; verify Monitoring shows `job_run` rows after the first minute tick.
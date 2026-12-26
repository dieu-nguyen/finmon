# 0020. finmon v2 is one Node app on Hostinger Web Apps

Status: accepted
Date: 2026-12-27

## Context

finmon today is a Python FastAPI API, a Vite React frontend, and long-running job processes. Hostinger Web Hosting and Web Apps Hosting run one Node.js process per site, stop requests after 120 seconds, do not support always-on workers, and offer Node.js script cron jobs stopped after 30 minutes.

## Decision

finmon v2 lives in `finmon-v2/` as one TypeScript application: Fastify serves `/api` and the built Vite static assets from `dist/server.js`. Deploy as a Hostinger backend (Fastify) Web App on Node 22 LTS.

We did not choose Next.js App Router so the existing React pages and routing can move with minimal rewrite.

Outgoing integrations only: DNSE OpenAPI, VietCap IQ HTTP, Telegram (webhook), Google OAuth, and SMTP for password reset.

## Consequences

No Python runtime on Hostinger for this app. Local development can still run the v1 stack until cutover. Build spec: `docs/finmon-v2-architecture.md`.
# 0023. Users, roles, and future plans

Status: accepted
Date: 2026-12-27

## Context

v1 is single-tenant: one watchlist, one alert list, no login. v2 will be published to multiple users on Hostinger.

## Decision

Authentication uses Better Auth with Google OAuth and email/password. Signup is open. Email verification is not required; forgot-password email is required when SMTP is configured.

Roles: `user` and `admin`. `admin` is required on every `/api/admin/*` handler. Admins can deactivate users; deactivated users lose active sessions.

Rate limits: auth endpoints per IP; API per user via DB-backed buckets, with stricter limits for heavy reads configured in admin Config.

Plans: tables `plan`, `plan_entitlement`, and `user_plan` ship in v2 with a seeded free plan. Feature flags and per-role limits consult plan entitlements when present, then role defaults from Config.

First admin is created from `ADMIN_EMAIL` at bootstrap; v1 personal rows are copied to that user.

## Consequences

Every non-auth API route requires a session. Secrets (DNSE, Google, Telegram, DB) stay in environment variables, not the Config page.
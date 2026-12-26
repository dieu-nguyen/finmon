# 0025. Feature flags and admin config

Status: accepted
Date: 2026-12-27

## Context

v2 exposes admin tools and may hide features such as paper trade. Future subscription tiers will gate capabilities.

## Decision

`feature_flag` rows key nav destinations and API groups: `enabled`, `allowed_roles` JSON, `allowed_plans` JSON (for later). The client reads `/api/me/features`; the server enforces the same flag before handlers run.

`app_config` stores non-secret tunables editable from the admin Config page:
- scan thresholds (named min score, look-alike min score and top K, Telegram preview cap)
- job settings (quote slot enablement, EOD time, company profile cadence)
- per-role limits (alerts, watchlist size, look-alike defs, API rate buckets)
- site announcement banner text

Trade remains behind a flag default off.

## Consequences

Disabling a flag hides nav and returns 404 or 403 on matching APIs. Config changes are audited in `admin_audit`.
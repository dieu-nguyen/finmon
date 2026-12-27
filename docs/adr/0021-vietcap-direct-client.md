# 0021. Company data uses VietCap HTTP directly

Status: accepted
Date: 2026-12-27

## Context

v1 loads company profile and statements through vnstock with `source=VCI`, which is VietCap. There is no official vnstock runtime for Node. An unofficial `vnstock-js` package wraps the same VietCap endpoints.

## Decision

v2 calls VietCap IQ `iq-insight-service` over HTTP from our own client (`finmon-v2/src/clients/vietcap.ts`). We do not depend on `vnstock-js`.

Responses are mapped into the existing `company_cache.payload` shape (`profile`, `statements`, `ratios` with `item_id` rows) so the Company UI keeps the same field ids.

`symbol.board` from DNSE supplies exchange on the profile; VietCap `comGroupCode` is not used for HOSE/HNX/UPCOM display. When overview `marketCap` is zero, yearly ratio `marketCap` fills the gap.

## Consequences

VietCap has no published SLA or rate limit. Failures surface on the admin monitoring page; cached rows stay until refresh succeeds. v1 `vnstock_client.py` is not used in v2.
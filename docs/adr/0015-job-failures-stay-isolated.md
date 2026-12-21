# 0015. A unit failure is logged, saved, and left inside the run

Status: accepted
Date: 2026-12-12

## Context

Jobs walk many units: a ticker, a pattern, an alert, a company part, or one vendor endpoint. A bare `except` that returns, or a single exception that rolls back the whole loop, hides the failed unit and throws away the units that already succeeded. The API process has to stay up either way. A log line is how we see the failure. The log call itself must not become the crash.

This record is the rule. The jobs follow it.

## Decision

A caught failure logs before the job continues or returns. The line names the job, the unit, and the exception type and message. `log.exception` is used when the stack matters. The logger does not propagate. If writing the log fails, that failure is ignored and the job continues.

The unit is the thing the loop can skip: one ticker, one pattern on one ticker, one alert, one company part, or one quote endpoint. The job finishes the other units, writes their results, and records the failed units on the same result: `request.errors`, `bar_sync.last_error`, the watermark message, or the finish line. The run status stays ok when the loop finished.

The run is failed only when it cannot start or cannot save. That is missing credentials, an auth rejection that makes every later call useless, a lock that is not held, a database write that did not commit, or a shared input that could not be built (the instrument list, the bar windows). A unit failure does not raise out of the job, and it does not roll back units that already committed.

An HTTP handler for one user action may still return an error for that action. It logs the cause. The exception stays attached to that response. `from None` is not used to drop it.

A bad optional value is not a failure. A rate-limit header that is not a number stays a parse fallback and does not get an error line.

Vendor libraries that print response bodies stay quiet. Our one-line log is the record of that call.

## Consequences

A named market scan and a look-alike score keep going after one ticker fails. The warning names the ticker and pattern, `request.errors` stores it, and the other hits are written. The run stays ok. A Scan-tab pattern that raises is stored the same way and the other patterns on that ticker are kept. The symbol Scan tab shows those errors. The run fails, and the HTTP error keeps the cause, only when the shared window cannot be loaded.

A quote poll commits each watchlist ticker on its own. A failed ticker is logged and named on the watermark. The watermark stays ok. The other quotes are saved. VNINDEX and VN30 are retried when the call fails or today's bar is missing. After the pass, each failed ticker is tried once more. A name-resolution failure stops the pass. Alerts still run. One alert send that raises or returns false is logged and skipped. The other alerts are saved. A DNSE quote logs a failed trades, quotes, or secdef call and still returns the parts that arrived. A company part that fails is logged and left empty so the other parts return. A company route that cannot start logs the cause and returns 503 with that exception attached.

Backfill already isolates a ticker, logs skip or error, and prints one finish line. A 401 or 403 stops the process with a logged fatal exit. A lock query that fails is logged and then raised. A non-auth failure of the shared instrument list fails the whole run, and the outer handler logs it.

A Telegram send failure is logged and does not change the saved scan. `report` and `warn` swallow a broken log handler so the log line itself cannot fail the job.

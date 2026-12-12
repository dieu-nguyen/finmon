# 0014. A unit failure is logged, saved, and left inside the run

Status: accepted
Date: 2026-12-12

## Context

Jobs walk many units: a ticker, a pattern, an alert, a company part, or one vendor endpoint. A bare `except` that returns, or a single exception that rolls back the whole loop, hides the failed unit and throws away the units that already succeeded. The API process has to stay up either way. A log line is how we see the failure. The log call itself must not become the crash.

This record is the rule. It does not change the jobs.

## Decision

A caught failure logs before the job continues or returns. The line names the job, the unit, and the exception type and message. `log.exception` is used when the stack matters. The logger does not propagate. If writing the log fails, that failure is ignored and the job continues.

The unit is the thing the loop can skip: one ticker, one pattern on one ticker, one alert, one company part, or one quote endpoint. The job finishes the other units, writes their results, and records the failed units on the same result: `request.errors`, `bar_sync.last_error`, the watermark message, or the finish line. The run status stays ok when the loop finished.

The run is failed only when it cannot start or cannot save. That is missing credentials, an auth rejection that makes every later call useless, a lock that is not held, a database write that did not commit, or a shared input that could not be built (the instrument list, the bar windows). A unit failure does not raise out of the job, and it does not roll back units that already committed.

An HTTP handler for one user action may still return an error for that action. It logs the cause. The exception stays attached to that response. `from None` is not used to drop it.

A bad optional value is not a failure. A rate-limit header that is not a number stays a parse fallback and does not get an error line.

Vendor libraries that print response bodies stay quiet. Our one-line log is the record of that call.

## Consequences

Named market scan already follows this for ticker and pattern pairs. `score_named` logs the warning, stores `request.errors`, keeps status ok, and writes the other hits. The finish line reports `failed`. The Telegram send after that run still swallows its exception with no log (`_notify_market`).

These paths still hide the failure or fail the whole run:

- Look-alike `_score_one` marks that pattern failed and commits, with no log. The daily loop does continue to the next pattern. `execute_lookalike` marks the run failed when windows fail or the outer body raises, with no message and no log. A Telegram send failure returns success and does not log.
- A named Scan-tab run treats one pattern exception as a failed run for every pattern on that ticker. The failure is logged and stored, then raised as HTTP 500.
- `score_lookalike` has no per-ticker guard. An exception there fails that pattern.
- Quote ingest commits every watchlist ticker in one transaction. One ticker rolls the poll back, writes an error watermark, and raises. There is no per-ticker log. APScheduler keeps the API process up. The other quotes from that poll are not saved.
- Alert evaluation has no guard around send. `TelegramSender.send` returns false on a non-200 and raises on a transport error. A raise skips the rest of the rules and skips the commit. A false return is not logged. Recorded deliveries are only the sends that returned true, and those rows store `telegram_ok=true`.
- `latest_quote` tries trades, quotes, and secdef. Each `HTTPError` is ignored with no log. The partial quote is returned.
- Company `vnstock` reads log and return an empty part. `CompanyLoad._part` swallows a second time with no log if the future itself raises. The company routes answer 503 and drop the cause.
- Backfill already isolates a ticker: it writes that row's status, logs skip or error, and prints one finish line. A 401 or 403 stops the process with a logged fatal exit. Taking the lock logs when the lock is busy. The lock query itself re-raises with no log. A non-auth failure of the shared instrument list fails the whole run, and the outer handler logs it.

Follow-up work applies this decision to those paths. It does not add a new job runner.

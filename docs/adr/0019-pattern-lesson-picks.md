# 0019. The pattern lesson reads stored picks

Status: accepted
Date: 2026-12-20

## Context

ADR 0018 stores every past match in `pattern_history_hit` and chooses the lesson examples when the page loads. That choice sorts the rows for the pattern by score and 3-session volume. The table is indexed by `pattern`, not by that sort. Double bottom already has 26,308 rows. A later walk of more patterns, or a larger double bottom walk, makes that sort slower on every page load. The examples should also stay the same until someone chooses new ones.

## Decision

`pattern_history_hit` has `is_picked`, default 0. The index is `(pattern, is_picked)`. The lesson page reads the rows where `pattern` matches and `is_picked` is 1. It does not rank the table on each load.

The pick uses the same rule as before. Prefer a match with at least 10 sessions after it. When both states exist, mark one forming row and one confirmed row. Each is the highest score, then the average volume of the 3 sessions ending at that match, then ticker, then `window_end`. Prefer two different tickers. If one state has no row, fill from the other matches. Clear the previous picks for that pattern, then set `is_picked` to 1 on the chosen rows. Those marks stay until the next pick.

The history walk and the pick are manual. They are not part of the market scan, backfill, or the 30-minute job. Run them from `backend`, with that environment's virtualenv and database settings. A quarter later, walk the stored daily bars again and pick again. The walk replaces that pattern's history rows, then picks.

Walk and pick one pattern, or every named pattern:

```bash
.venv/bin/python -m app.jobs.pattern_history --pattern double_bottom
.venv/bin/python -m app.jobs.pattern_history --all
```

Pick again from rows already stored, without walking the bars:

```bash
.venv/bin/python -m app.jobs.pattern_history --pattern double_bottom --pick
.venv/bin/python -m app.jobs.pattern_history --all --pick
```

If the schema is behind, apply migrations first:

```bash
.venv/bin/alembic upgrade head
```

The double bottom walk on 2026-12-20 is already stored. After `is_picked` is added, only the pick command is needed for that stored walk. The next full refresh is the walk command, which picks at the end.

## Consequences

ADR 0018 still holds for the education page, the separate history store, the video, the chart marks, the language toggle, and the full-width lesson. The sentence that the lesson chooses examples on each load is superseded by this decision. The page shows the marked rows until the next pick.

# 0018. Each pattern has an education page

Status: accepted
Date: 2026-12-20

## Context

ADR 0009 made the Patterns page a catalog of cards: schematic, short shape, how to read forming versus confirmed, Favorite, and Scan. That page does not explain what the pattern means, which trend it follows, or when to use it. The live named scan keeps only a hit inside the last 10 sessions, so it cannot supply an older chart example.

## Decision

Each pattern opens its own education page at `/patterns/{id}`. The page explains the pattern, the trend it follows, when to use it, and how to read forming versus confirmed. Favorite and Scan sit next to the pattern name at the top of the lesson. Favorite uses the same stored list as the catalog, so a favorite marked on the lesson also pins that card on the Patterns page.

History examples come from a one-time walk of stored daily bars. The walk uses the same detector as the live scan, on earlier windows, and stores each distinct shape in `pattern_history_hit`. Those rows are separate from `scan_hit`. The lesson shows at most two examples. When both states exist, one is forming and one is confirmed. Each chart has a short note of the two lows, the neckline, and whether that match was forming or confirmed. How those two rows are chosen and kept is in `docs/adr/0019-pattern-lesson-picks.md`. The walk is not part of the market scan, backfill, or the 30-minute job.

A chosen YouTube lesson is stored once in `pattern_video` and embedded on the page. Every named pattern has a lesson, a stored video, and the same history walk. A pattern with no stored examples or video still says so.

The lesson uses the full width of the page, so the text, the history charts, and the video grow with the screen. The Patterns page and the lesson have a language toggle at the top right. The choice is stored in the browser. Vietnamese copy covers the catalog and every lesson: names, shapes, how to read, meaning, trend, and when to use the pattern.

On a double bottom chart the mark is the full W: the high before the first low, the two lows, the peak, and the high after the second low. A line joins the two bottoms. A line joins the two or three tops. A dashed trend line runs from the high before the pattern to the first low. That trend line is a guide and can be wrong. A double top uses the same lines, mirrored.

## Consequences

ADR 0009 still holds for the catalog, the teaching rank, and Scan. The sentence that the Patterns page is only the card introduction is superseded by this decision. The live scan rules, freshness, floor, and cap are unchanged. The stored lesson picks are in ADR 0019.

import { describe, expect, it } from "vitest";
import { aggregateCandles, chartWindow, splitAggregated, subtractMonths } from "../src/core/chartBars";

const bar = (date: string, open: number, high: number, low: number, close: number, volume = 10) => ({
  date,
  open,
  high,
  low,
  close,
  volume,
  value: volume * close,
});

describe("chartBars", () => {
  it("subtracts months and clamps to the month end", () => {
    expect(subtractMonths("2026-03-31", 1)).toBe("2026-02-28");
    expect(subtractMonths("2026-01-15", 2)).toBe("2025-11-15");
  });

  it("anchors a months window on the newest stored bar", () => {
    expect(chartWindow("2026-12-25", null, null, 3)).toEqual(["2026-09-25", "2026-12-25"]);
  });

  it("buckets ISO weeks dated by their last session", () => {
    const bars = [
      bar("2026-12-21", 10, 12, 9, 11),
      bar("2026-12-24", 11, 15, 10, 14),
      bar("2026-12-28", 14, 14, 8, 9),
    ];
    expect(aggregateCandles(bars, "week")).toEqual([
      { date: "2026-12-24", open: 10, high: 15, low: 9, close: 14, volume: 20, value: 250 },
      { date: "2026-12-28", open: 14, high: 14, low: 8, close: 9, volume: 10, value: 90 },
    ]);
  });

  it("keeps the ISO week across a year boundary", () => {
    const weeks = aggregateCandles([bar("2026-12-31", 1, 1, 1, 1), bar("2027-01-01", 2, 2, 2, 2)], "week");
    expect(weeks).toHaveLength(1);
    expect(weeks[0].date).toBe("2027-01-01");
  });

  it("aggregates warmup apart from the visible window", () => {
    const bars = [bar("2026-11-27", 1, 1, 1, 1), bar("2026-12-01", 2, 2, 2, 2), bar("2026-12-02", 3, 3, 3, 3)];
    const [warmup, visible] = splitAggregated(bars, "2026-12-01", "2026-12-31", "month");
    expect(warmup.map((b) => b.date)).toEqual(["2026-11-27"]);
    expect(visible).toEqual([{ date: "2026-12-02", open: 2, high: 3, low: 2, close: 3, volume: 20, value: 50 }]);
  });
});

import { describe, expect, it } from "vitest";
import { LOOKBACK, detect } from "../src/core/patterns/named";
import type { Window } from "../src/core/patterns/windows";

const AS_OF = "2026-09-28";

function addDays(ymd: string, days: number): string {
  const [year, month, day] = ymd.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function series(n = LOOKBACK): { highs: number[]; lows: number[]; closes: number[] } {
  return { highs: Array.from({ length: n }, () => 110), lows: Array.from({ length: n }, () => 100), closes: Array.from({ length: n }, () => 105) };
}

function bar(row: { highs: number[]; lows: number[]; closes: number[] }, index: number, high: number, low: number, close: number): void {
  row.highs[index] = high;
  row.lows[index] = low;
  row.closes[index] = close;
}

function windowFrom(row: ReturnType<typeof series>, asOf = AS_OF): Window {
  const n = row.closes.length;
  const dates = Array.from({ length: n }, (_, i) => addDays(asOf, i - (n - 1)));
  return {
    closes: [...row.closes],
    window_start: dates[0],
    window_end: dates[n - 1],
    highs: [...row.highs],
    lows: [...row.lows],
    dates,
  };
}

function doubleBottom(left: number, peak: number, right: number): Window {
  const row = series();
  bar(row, left, 96, 90, 92);
  bar(row, peak, 130, 120, 125);
  bar(row, right, 96, 90, 92);
  return windowFrom(row);
}

describe("named pattern detect", () => {
  it("finds a fresh double bottom at the right edge", () => {
    const fresh = doubleBottom(74, 82, 89);
    const hit = detect(fresh, "double_bottom");
    expect(hit).not.toBeNull();
    expect(hit?.state).toBe("forming");
    expect(hit?.score).toBe(1);
    expect(hit?.swings.points.at(-1)?.date).toBe(fresh.dates[89]);
    expect(hit?.swings.confirmed_on).toBeUndefined();
    expect(hit?.swings.points.at(-1)?.price).toBe(90);
    expect(hit?.window_end).toBe(fresh.window_end);
    expect(hit?.swings.neckline[0]?.price).toBe(130);
    expect(hit?.swings.neckline[1]?.date).toBe(fresh.window_end);
  });

  it("ignores a double bottom that finished too far from the window end", () => {
    expect(detect(doubleBottom(44, 52, 59), "double_bottom")).toBeNull();
  });
});
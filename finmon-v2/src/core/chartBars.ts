import { resolveWindow } from "./barsWindow.js";

export const INTERVALS = new Set(["day", "week", "month"]);

export type Candle = {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  value: number;
};

function monthLength(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function subtractMonths(anchor: string, months: number): string {
  const [y, m, d] = anchor.split("-").map(Number);
  const index = y * 12 + (m - 1) - months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  const day = Math.min(d, monthLength(year, month));
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Months count back from the ticker's newest stored bar; otherwise the default one-year window. */
export function chartWindow(
  newest: string | null,
  from: string | null,
  to: string | null,
  months: number | null,
): [string, string] {
  if (months == null) return resolveWindow(from, to);
  if (months < 1) throw new Error("invalid months");
  const anchor = newest ?? resolveWindow(null, null)[1];
  return [subtractMonths(anchor, months), anchor];
}

function isoWeekKey(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const dow = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dow);
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((date.getTime() - yearStart) / 86_400_000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${week}`;
}

function bucketKey(day: string, interval: string): string {
  return interval === "week" ? isoWeekKey(day) : day.slice(0, 7);
}

function one(bar: Candle): Candle {
  return {
    date: bar.date,
    open: Number(bar.open),
    high: Number(bar.high),
    low: Number(bar.low),
    close: Number(bar.close),
    volume: Number(bar.volume),
    value: Number(bar.value ?? 0),
  };
}

export function aggregateCandles(bars: Candle[], interval: string): Candle[] {
  if (!INTERVALS.has(interval)) throw new Error("invalid interval");
  const ordered = [...bars].sort((a, b) => a.date.localeCompare(b.date));
  if (interval === "day" || !ordered.length) return ordered.map(one);
  const groups: Candle[][] = [];
  let key: string | null = null;
  for (const bar of ordered) {
    const bucket = bucketKey(bar.date, interval);
    if (bucket !== key) {
      groups.push([]);
      key = bucket;
    }
    groups[groups.length - 1].push(bar);
  }
  return groups.map((group) => ({
    date: group[group.length - 1].date,
    open: Number(group[0].open),
    high: Math.max(...group.map((b) => Number(b.high))),
    low: Math.min(...group.map((b) => Number(b.low))),
    close: Number(group[group.length - 1].close),
    volume: group.reduce((s, b) => s + Number(b.volume), 0),
    value: group.reduce((s, b) => s + Number(b.value ?? 0), 0),
  }));
}

/** Warmup candles strictly before `from`, and the visible window, aggregated apart. */
export function splitAggregated(bars: Candle[], from: string, to: string, interval: string): [Candle[], Candle[]] {
  const warmup = bars.filter((b) => b.date < from);
  const visible = bars.filter((b) => b.date >= from && b.date <= to);
  return [aggregateCandles(warmup, interval), aggregateCandles(visible, interval)];
}

export function addDays(day: string, days: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

import type { Hit, MethodResult, SwingsPayload } from "./lookalike";
import { register, type ScanSpec } from "./registry";
import { detectStructure } from "./structures";
import type { Window } from "./windows";

export const LOOKBACK = 90;
export const CUP_LOOKBACK = 180;
export const CUP_MIN_SPAN = 90;
export const FRESH_SESSIONS = 10;
export const SWING_BARS = 5;
export const PAIR_TOLERANCE = 0.03;
export const HEAD_PROMINENCE = 0.03;
export const HEAD_SCORE_SPAN = HEAD_PROMINENCE;
export const MIN_MOVE = 0.03;
export const RANGE_MIN = 0.06;
export const POLE_MIN = 0.08;
export const POLE_MAX_BARS = 36;
export const FLAG_RETRACE_MAX = 0.5;
export const FLAG_DRIFT_MIN = 0.02;
export const CONVERGE_MAX = 0.75;
export const DIVERGE_MIN = 1.25;
export const PARALLEL_LO = 0.8;
export const PARALLEL_HI = 1.25;
export const CUP_DEPTH_MIN = 0.12;
export const CUP_DEPTH_MAX = 0.55;
export const HANDLE_DEPTH_MAX = 0.5;
export const ROUND_DEPTH_MIN = 0.12;
export const ROUND_NEAR = 0.35;
export const ROUND_NEAR_BARS = 8;
export const VCP_FIRST_MIN = 0.1;
export const VCP_FIRST_MAX = 0.4;
export const VCP_TIGHTER = 0.75;
export const VCP_LAST_MAX = 0.12;
export const VCP_ADVANCE_MIN = 0.08;
export const VCP_MIN_SPAN = 15;
export const SCORE_FLOOR = 0.7;
export const HIT_CAP = 20;

export const PATTERNS = [
  "double_bottom",
  "double_top",
  "head_and_shoulders",
  "inverse_head_and_shoulders",
  "triple_top",
  "triple_bottom",
  "bull_flag",
  "bear_flag",
  "bull_pennant",
  "bear_pennant",
  "ascending_triangle",
  "descending_triangle",
  "symmetrical_triangle",
  "cup_and_handle",
  "rectangle",
  "rounding_bottom",
  "rounding_top",
  "falling_wedge",
  "rising_wedge",
  "broadening",
  "ascending_channel",
  "descending_channel",
  "volatility_contraction",
] as const;

export type PatternId = (typeof PATTERNS)[number];

export const PATTERN_LABELS: Record<PatternId, string> = {
  double_bottom: "Double bottom",
  double_top: "Double top",
  head_and_shoulders: "Head and shoulders",
  inverse_head_and_shoulders: "Inverse head and shoulders",
  triple_top: "Triple top",
  triple_bottom: "Triple bottom",
  bull_flag: "Bull flag",
  bear_flag: "Bear flag",
  bull_pennant: "Bull pennant",
  bear_pennant: "Bear pennant",
  ascending_triangle: "Ascending triangle",
  descending_triangle: "Descending triangle",
  symmetrical_triangle: "Symmetrical triangle",
  cup_and_handle: "Cup and handle",
  rectangle: "Rectangle",
  rounding_bottom: "Rounding bottom",
  rounding_top: "Rounding top",
  falling_wedge: "Falling wedge",
  rising_wedge: "Rising wedge",
  broadening: "Broadening",
  ascending_channel: "Ascending channel",
  descending_channel: "Descending channel",
  volatility_contraction: "Volatility contraction",
};

export type SwingKind = "high" | "low";

export type Swing = {
  index: number;
  kind: SwingKind;
  price: number;
  when: string;
};

export type NamedHit = {
  pattern: PatternId | string;
  score: number;
  state: string;
  window_start: string;
  window_end: string;
  swings: SwingsPayload;
  last_index: number;
};

export function swingIndexes(values: number[], options: { kind: SwingKind; side?: number }): number[] {
  const side = options.side ?? SWING_BARS;
  const higher = options.kind === "high";
  const n = values.length;
  const found: number[] = [];
  for (let i = side; i < n; i += 1) {
    const right = Math.min(side, n - 1 - i);
    const price = values[i];
    const neighbors = [...Array.from({ length: side }, (_, j) => i - side + j), ...Array.from({ length: right }, (_, j) => i + 1 + j)];
    if (higher && neighbors.some((j) => values[j] >= price)) continue;
    if (!higher && neighbors.some((j) => values[j] <= price)) continue;
    found.push(i);
  }
  return found;
}

export function findSwings(window: Window): Swing[] | null {
  const { highs, lows, dates, closes } = window;
  const n = closes.length;
  if (n === 0 || highs.length !== n || lows.length !== n || dates.length !== n) return null;
  const points: Swing[] = swingIndexes(highs, { kind: "high" }).map((i) => ({
    index: i,
    kind: "high",
    price: highs[i],
    when: dates[i],
  }));
  for (const i of swingIndexes(lows, { kind: "low" })) {
    points.push({ index: i, kind: "low", price: lows[i], when: dates[i] });
  }
  points.sort((a, b) => (a.index !== b.index ? a.index - b.index : a.kind === "high" ? -1 : 1));
  return points;
}

export function pairGap(left: number, right: number): number | null {
  const higher = left > right ? left : right;
  if (higher <= 0) return null;
  return Math.abs(left - right) / higher;
}

export function pairEvenness(left: number, right: number): number | null {
  const gap = pairGap(left, right);
  if (gap == null || gap > PAIR_TOLERANCE) return null;
  return 1 - gap / PAIR_TOLERANCE;
}

export function headClarity(prominence: number): number | null {
  if (prominence < HEAD_PROMINENCE) return null;
  return Math.min(1, (prominence - HEAD_PROMINENCE) / HEAD_SCORE_SPAN);
}

function freshFrom(n: number): number {
  return Math.max(0, n - FRESH_SESSIONS);
}

export function outcome(n: number, lastIndex: number, breakIndex: number | null): string | null {
  const fresh = freshFrom(n);
  if (breakIndex != null) {
    if (breakIndex >= fresh) return "confirmed";
    return null;
  }
  if (lastIndex >= fresh) return "forming";
  return null;
}

export function lineAt(i: number, i1: number, p1: number, i2: number, p2: number): number {
  if (i2 === i1) return p2;
  return p1 + ((p2 - p1) * (i - i1)) / (i2 - i1);
}

export function crossLevel(closes: number[], start: number, level: number, options: { above: boolean }): number | null {
  for (let i = start; i < closes.length; i += 1) {
    if (options.above && closes[i] > level) return i;
    if (!options.above && closes[i] < level) return i;
  }
  return null;
}

export function crossLine(
  closes: number[],
  start: number,
  i1: number,
  p1: number,
  i2: number,
  p2: number,
  options: { above: boolean },
): number | null {
  for (let i = start; i < closes.length; i += 1) {
    const level = lineAt(i, i1, p1, i2, p2);
    if (options.above && closes[i] > level) return i;
    if (!options.above && closes[i] < level) return i;
  }
  return null;
}

function payload(
  pattern: string,
  roles: string[],
  group: readonly Swing[],
  neckFrom: Swing,
  neckTo: string,
  neckPrice: number,
  confirmedOn?: string | null,
): SwingsPayload {
  const row: SwingsPayload = {
    pattern,
    points: roles.map((role, idx) => ({
      role,
      date: group[idx].when,
      price: group[idx].price,
    })),
    neckline: [
      { date: neckFrom.when, price: neckFrom.price },
      { date: neckTo, price: neckPrice },
    ],
  };
  if (confirmedOn != null) row.confirmed_on = confirmedOn;
  return row;
}

function makeHit(
  pattern: string,
  score: number,
  state: string,
  window: Window,
  roles: string[],
  group: readonly Swing[],
  neckFrom: Swing,
  neckPrice: number,
  lastIndex: number,
  confirmedOn?: string | null,
): NamedHit {
  return {
    pattern,
    score,
    state,
    window_start: group[0].when,
    window_end: window.window_end,
    swings: payload(pattern, roles, group, neckFrom, window.window_end, neckPrice, state === "confirmed" ? confirmedOn : null),
    last_index: lastIndex,
  };
}

function* sequences(swings: Swing[], kinds: readonly SwingKind[]): Generator<readonly Swing[]> {
  const width = kinds.length;
  for (let i = 0; i <= swings.length - width; i += 1) {
    const group = swings.slice(i, i + width);
    if (group.some((item, idx) => item.kind !== kinds[idx])) continue;
    if (group.some((item, pos) => pos < width - 1 && item.index >= group[pos + 1].index)) continue;
    yield group;
  }
}

function best(candidates: NamedHit[]): NamedHit | null {
  if (candidates.length === 0) return null;
  const sorted = [...candidates].sort((a, b) => (b.score !== a.score ? b.score - a.score : b.last_index - a.last_index));
  const top = sorted[0];
  if (top.score < SCORE_FLOOR) return null;
  return top;
}

function doubleBottom(window: Window, swings: Swing[]): NamedHit[] {
  const closes = window.closes;
  const n = closes.length;
  const found: NamedHit[] = [];
  for (const group of sequences(swings, ["low", "high", "low"])) {
    const [left, peak, right] = group;
    if (peak.price <= left.price || peak.price <= right.price) continue;
    const even = pairEvenness(left.price, right.price);
    if (even == null) continue;
    const breakAt = crossLevel(closes, right.index, peak.price, { above: true });
    const state = outcome(n, right.index, breakAt);
    if (state == null) continue;
    const confirmedOn = state === "confirmed" && breakAt != null ? window.dates[breakAt] : null;
    found.push(
      makeHit("double_bottom", even, state, window, ["low", "peak", "low"], group, peak, peak.price, right.index, confirmedOn),
    );
  }
  return found;
}

function doubleTop(window: Window, swings: Swing[]): NamedHit[] {
  const closes = window.closes;
  const n = closes.length;
  const found: NamedHit[] = [];
  for (const group of sequences(swings, ["high", "low", "high"])) {
    const [left, trough, right] = group;
    if (trough.price >= left.price || trough.price >= right.price) continue;
    const even = pairEvenness(left.price, right.price);
    if (even == null) continue;
    const breakAt = crossLevel(closes, right.index, trough.price, { above: false });
    const state = outcome(n, right.index, breakAt);
    if (state == null) continue;
    const confirmedOn = state === "confirmed" && breakAt != null ? window.dates[breakAt] : null;
    found.push(
      makeHit("double_top", even, state, window, ["high", "trough", "high"], group, trough, trough.price, right.index, confirmedOn),
    );
  }
  return found;
}

function shoulders(window: Window, swings: Swing[], options: { inverse: boolean }): NamedHit[] {
  const closes = window.closes;
  const n = closes.length;
  const pattern = options.inverse ? "inverse_head_and_shoulders" : "head_and_shoulders";
  const kinds = options.inverse
    ? (["low", "high", "low", "high", "low"] as const)
    : (["high", "low", "high", "low", "high"] as const);
  const roles = options.inverse
    ? ["shoulder", "peak", "head", "peak", "shoulder"]
    : ["shoulder", "trough", "head", "trough", "shoulder"];
  const found: NamedHit[] = [];
  for (const group of sequences(swings, kinds)) {
    const [left, mid1, head, mid2, right] = group;
    const even = pairEvenness(left.price, right.price);
    if (even == null) continue;
    let prominence: number;
    let peaksOk: boolean;
    let above: boolean;
    if (options.inverse) {
      const base = left.price < right.price ? left.price : right.price;
      if (base <= 0 || head.price >= base) continue;
      prominence = (base - head.price) / base;
      peaksOk =
        mid1.price > left.price &&
        mid1.price > right.price &&
        mid1.price > head.price &&
        mid2.price > left.price &&
        mid2.price > right.price &&
        mid2.price > head.price;
      above = true;
    } else {
      const base = left.price > right.price ? left.price : right.price;
      if (base <= 0 || head.price <= base) continue;
      prominence = (head.price - base) / base;
      peaksOk =
        mid1.price < left.price &&
        mid1.price < right.price &&
        mid1.price < head.price &&
        mid2.price < left.price &&
        mid2.price < right.price &&
        mid2.price < head.price;
      above = false;
    }
    if (!peaksOk) continue;
    const clarity = headClarity(prominence);
    if (clarity == null) continue;
    const breakAt = crossLine(closes, right.index, mid1.index, mid1.price, mid2.index, mid2.price, { above });
    const state = outcome(n, right.index, breakAt);
    if (state == null) continue;
    const neckPrice = lineAt(n - 1, mid1.index, mid1.price, mid2.index, mid2.price);
    const score = (even + clarity) / 2;
    const confirmedOn = state === "confirmed" && breakAt != null ? window.dates[breakAt] : null;
    found.push(makeHit(pattern, score, state, window, roles, group, mid1, neckPrice, right.index, confirmedOn));
  }
  return found;
}

export function patternLookback(pattern: string): number {
  if (!PATTERNS.includes(pattern as PatternId)) throw new Error(pattern);
  if (pattern === "cup_and_handle") return CUP_LOOKBACK;
  return LOOKBACK;
}

function sliceWindow(window: Window, length: number): Window {
  const n = window.closes.length;
  if (length >= n) return window;
  const start = n - length;
  return {
    closes: window.closes.slice(start),
    window_start: window.dates[start],
    window_end: window.window_end,
    highs: window.highs.slice(start),
    lows: window.lows.slice(start),
    dates: window.dates.slice(start),
  };
}

export function detect(window: Window, pattern: string): NamedHit | null {
  if (!PATTERNS.includes(pattern as PatternId)) throw new Error(pattern);
  const view = sliceWindow(window, patternLookback(pattern));
  const swings = findSwings(view);
  if (!swings) return null;
  let candidates: NamedHit[];
  if (pattern === "double_bottom") candidates = doubleBottom(view, swings);
  else if (pattern === "double_top") candidates = doubleTop(view, swings);
  else if (pattern === "head_and_shoulders") candidates = shoulders(view, swings, { inverse: false });
  else if (pattern === "inverse_head_and_shoulders") candidates = shoulders(view, swings, { inverse: true });
  else candidates = detectStructure(pattern, view, swings);
  return best(candidates);
}

export function matchAll(window: Window): NamedHit[] {
  const found: NamedHit[] = [];
  for (const pattern of PATTERNS) {
    const hit = detect(window, pattern);
    if (hit != null) found.push(hit);
  }
  return found;
}

function asRow(ticker: string, hit: NamedHit): Hit {
  return {
    ticker,
    score: hit.score,
    window_start: hit.window_start,
    window_end: hit.window_end,
    state: hit.state,
    swings: hit.swings,
    pattern: hit.pattern,
  };
}

export const scoreNamed = register("named")(function scoreNamed(spec: ScanSpec, windows: Record<string, Window>): MethodResult {
  const pattern = String(spec.pattern ?? "");
  if (!PATTERNS.includes(pattern as PatternId)) throw new Error(pattern);
  const ranked: { score: number; ticker: string; hit: NamedHit }[] = [];
  const errors: (readonly [string, string, string])[] = [];
  for (const ticker of Object.keys(windows).sort()) {
    try {
      const hit = detect(windows[ticker], pattern);
      if (hit == null) continue;
      ranked.push({ score: hit.score, ticker, hit });
    } catch (exc) {
      const message = `${exc instanceof Error ? exc.constructor.name : "Error"}: ${exc}`;
      errors.push([ticker, pattern, message.slice(0, 300)]);
    }
  }
  ranked.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.ticker.localeCompare(b.ticker)));
  const hits = ranked.map(({ ticker, hit }) => asRow(ticker, hit));
  return {
    hits,
    compared_count: Object.keys(windows).length,
    reference_compared: true,
    errors,
  };
});
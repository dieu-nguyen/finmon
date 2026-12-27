import {
  CONVERGE_MAX,
  CUP_DEPTH_MAX,
  CUP_DEPTH_MIN,
  CUP_MIN_SPAN,
  DIVERGE_MIN,
  FLAG_DRIFT_MIN,
  FLAG_RETRACE_MAX,
  HANDLE_DEPTH_MAX,
  MIN_MOVE,
  PAIR_TOLERANCE,
  PARALLEL_HI,
  PARALLEL_LO,
  POLE_MAX_BARS,
  POLE_MIN,
  RANGE_MIN,
  ROUND_DEPTH_MIN,
  ROUND_NEAR,
  ROUND_NEAR_BARS,
  SCORE_FLOOR,
  SWING_BARS,
  VCP_ADVANCE_MIN,
  VCP_FIRST_MAX,
  VCP_FIRST_MIN,
  VCP_LAST_MAX,
  VCP_MIN_SPAN,
  VCP_TIGHTER,
  type NamedHit,
  type Swing,
  crossLevel,
  crossLine,
  lineAt,
  outcome,
  pairEvenness,
  pairGap,
} from "./named";
import type { Window } from "./windows";

function strength(move: number, minimum: number): number | null {
  if (move < minimum) return null;
  return Math.min(1, 0.5 + 0.5 * ((move - minimum) / minimum));
}

function rise(earlier: Swing, later: Swing): number {
  if (earlier.price <= 0) return 0;
  return (later.price - earlier.price) / earlier.price;
}

function fall(earlier: Swing, later: Swing): number {
  if (earlier.price <= 0) return 0;
  return (earlier.price - later.price) / earlier.price;
}

function alternating(swings: Swing[]): Swing[] {
  const out: Swing[] = [];
  for (const swing of swings) {
    if (out.length === 0 || out[out.length - 1].kind !== swing.kind) {
      out.push(swing);
      continue;
    }
    const prev = out[out.length - 1];
    if (swing.kind === "high" && swing.price > prev.price) out[out.length - 1] = swing;
    else if (swing.kind === "low" && swing.price < prev.price) out[out.length - 1] = swing;
  }
  return out;
}

function gapRatio(h1: Swing, h2: Swing, l1: Swing, l2: Swing): number | null {
  const start = h1.index < l1.index ? h1.index : l1.index;
  const end = h2.index > l2.index ? h2.index : l2.index;
  if (end <= start) return null;
  const upperStart = lineAt(start, h1.index, h1.price, h2.index, h2.price);
  const lowerStart = lineAt(start, l1.index, l1.price, l2.index, l2.price);
  const upperEnd = lineAt(end, h1.index, h1.price, h2.index, h2.price);
  const lowerEnd = lineAt(end, l1.index, l1.price, l2.index, l2.price);
  const startGap = upperStart - lowerStart;
  const endGap = upperEnd - lowerEnd;
  if (startGap <= 0 || endGap <= 0) return null;
  return endGap / startGap;
}

function neck(window: Window, a: Swing, b: Swing): readonly [readonly [string, number], readonly [string, number]] {
  const end = window.closes.length - 1;
  const price = lineAt(end, a.index, a.price, b.index, b.price);
  return [
    [a.when, a.price],
    [window.window_end, price],
  ] as const;
}

function levelLine(window: Window, swing: Swing, price: number): readonly [readonly [string, number], readonly [string, number]] {
  return [
    [swing.when, price],
    [window.window_end, price],
  ] as const;
}

function structureHit(
  pattern: string,
  score: number,
  state: string,
  window: Window,
  roles: string[],
  group: readonly Swing[],
  neckPoints: readonly (readonly [string, number])[],
  lastIndex: number,
): NamedHit {
  return {
    pattern,
    score,
    state,
    window_start: group[0].when,
    window_end: window.window_end,
    swings: {
      pattern,
      points: roles.map((role, idx) => ({ role, date: group[idx].when, price: group[idx].price })),
      neckline: neckPoints.map(([day, price]) => ({ date: day, price })),
    },
    last_index: lastIndex,
  };
}

function outside(closes: number[], start: number, h1: Swing, h2: Swing, l1: Swing, l2: Swing): number | null {
  for (let i = start; i < closes.length; i += 1) {
    const upper = lineAt(i, h1.index, h1.price, h2.index, h2.price);
    const lower = lineAt(i, l1.index, l1.price, l2.index, l2.price);
    if (closes[i] > upper || closes[i] < lower) return i;
  }
  return null;
}

type FourRule = (
  window: Window,
  pattern: string,
  group: readonly Swing[],
  h1: Swing,
  h2: Swing,
  l1: Swing,
  l2: Swing,
) => NamedHit | null;

function four(window: Window, swings: Swing[], pattern: string, rule: FourRule): NamedHit[] {
  const alt = alternating(swings);
  const found: NamedHit[] = [];
  for (let i = 0; i <= alt.length - 4; i += 1) {
    const group = alt.slice(i, i + 4);
    const highs = group.filter((swing) => swing.kind === "high");
    const lows = group.filter((swing) => swing.kind === "low");
    if (highs.length !== 2 || lows.length !== 2) continue;
    const hit = rule(window, pattern, group, highs[0], highs[1], lows[0], lows[1]);
    if (hit != null) found.push(hit);
  }
  return found;
}

function bounded(
  window: Window,
  pattern: string,
  group: readonly Swing[],
  h1: Swing,
  h2: Swing,
  l1: Swing,
  l2: Swing,
  options: {
    parts: (number | null)[];
    ratioOk: (ratio: number) => boolean;
    breakAt: number | null;
    neck: readonly (readonly [string, number])[];
  },
): NamedHit | null {
  if (options.parts.some((part) => part == null)) return null;
  const ratio = gapRatio(h1, h2, l1, l2);
  if (ratio == null || !options.ratioOk(ratio)) return null;
  const last = group[group.length - 1];
  const state = outcome(window.closes.length, last.index, options.breakAt);
  if (state == null) return null;
  const parts = options.parts as number[];
  const score = parts.reduce((sum, part) => sum + part, 0) / parts.length;
  const roles = group.map((swing) => swing.kind);
  return structureHit(pattern, score, state, window, roles, group, options.neck, last.index);
}

const ascending: FourRule = (window, pattern, group, h1, h2, l1, l2) => {
  const last = group[group.length - 1];
  return bounded(window, pattern, group, h1, h2, l1, l2, {
    parts: [pairEvenness(h1.price, h2.price), strength(rise(l1, l2), MIN_MOVE)],
    ratioOk: (ratio) => ratio <= CONVERGE_MAX,
    breakAt: crossLine(window.closes, last.index + 1, h1.index, h1.price, h2.index, h2.price, { above: true }),
    neck: [...neck(window, h1, h2), ...neck(window, l1, l2)],
  });
};

const descending: FourRule = (window, pattern, group, h1, h2, l1, l2) => {
  const last = group[group.length - 1];
  return bounded(window, pattern, group, h1, h2, l1, l2, {
    parts: [pairEvenness(l1.price, l2.price), strength(fall(h1, h2), MIN_MOVE)],
    ratioOk: (ratio) => ratio <= CONVERGE_MAX,
    breakAt: crossLine(window.closes, last.index + 1, l1.index, l1.price, l2.index, l2.price, { above: false }),
    neck: [...neck(window, l1, l2), ...neck(window, h1, h2)],
  });
};

const symmetrical: FourRule = (window, pattern, group, h1, h2, l1, l2) => {
  const last = group[group.length - 1];
  return bounded(window, pattern, group, h1, h2, l1, l2, {
    parts: [strength(fall(h1, h2), MIN_MOVE), strength(rise(l1, l2), MIN_MOVE)],
    ratioOk: (ratio) => ratio <= CONVERGE_MAX,
    breakAt: outside(window.closes, last.index + 1, h1, h2, l1, l2),
    neck: [...neck(window, h1, h2), ...neck(window, l1, l2)],
  });
};

const risingWedge: FourRule = (window, pattern, group, h1, h2, l1, l2) => {
  const last = group[group.length - 1];
  return bounded(window, pattern, group, h1, h2, l1, l2, {
    parts: [strength(rise(h1, h2), MIN_MOVE), strength(rise(l1, l2), MIN_MOVE)],
    ratioOk: (ratio) => ratio <= CONVERGE_MAX,
    breakAt: crossLine(window.closes, last.index + 1, l1.index, l1.price, l2.index, l2.price, { above: false }),
    neck: [...neck(window, l1, l2), ...neck(window, h1, h2)],
  });
};

const fallingWedge: FourRule = (window, pattern, group, h1, h2, l1, l2) => {
  const last = group[group.length - 1];
  return bounded(window, pattern, group, h1, h2, l1, l2, {
    parts: [strength(fall(h1, h2), MIN_MOVE), strength(fall(l1, l2), MIN_MOVE)],
    ratioOk: (ratio) => ratio <= CONVERGE_MAX,
    breakAt: crossLine(window.closes, last.index + 1, h1.index, h1.price, h2.index, h2.price, { above: true }),
    neck: [...neck(window, h1, h2), ...neck(window, l1, l2)],
  });
};

const rectangle: FourRule = (window, pattern, group, h1, h2, l1, l2) => {
  const upper = h1.price < h2.price ? h1.price : h2.price;
  const lower = l1.price > l2.price ? l1.price : l2.price;
  if (upper <= 0 || (upper - lower) / upper < RANGE_MIN) return null;
  const last = group[group.length - 1];
  return bounded(window, pattern, group, h1, h2, l1, l2, {
    parts: [pairEvenness(h1.price, h2.price), pairEvenness(l1.price, l2.price)],
    ratioOk: (ratio) => ratio >= PARALLEL_LO && ratio <= PARALLEL_HI,
    breakAt: outside(window.closes, last.index + 1, h1, h2, l1, l2),
    neck: [...neck(window, h1, h2), ...neck(window, l1, l2)],
  });
};

const broadening: FourRule = (window, pattern, group, h1, h2, l1, l2) => {
  const last = group[group.length - 1];
  return bounded(window, pattern, group, h1, h2, l1, l2, {
    parts: [strength(rise(h1, h2), MIN_MOVE), strength(fall(l1, l2), MIN_MOVE)],
    ratioOk: (ratio) => ratio >= DIVERGE_MIN,
    breakAt: outside(window.closes, last.index + 1, h1, h2, l1, l2),
    neck: [...neck(window, h1, h2), ...neck(window, l1, l2)],
  });
};

const ascendingChannel: FourRule = (window, pattern, group, h1, h2, l1, l2) => {
  const last = group[group.length - 1];
  return bounded(window, pattern, group, h1, h2, l1, l2, {
    parts: [strength(rise(h1, h2), MIN_MOVE), strength(rise(l1, l2), MIN_MOVE)],
    ratioOk: (ratio) => ratio >= PARALLEL_LO && ratio <= PARALLEL_HI,
    breakAt: crossLine(window.closes, last.index + 1, h1.index, h1.price, h2.index, h2.price, { above: true }),
    neck: [...neck(window, h1, h2), ...neck(window, l1, l2)],
  });
};

const descendingChannel: FourRule = (window, pattern, group, h1, h2, l1, l2) => {
  const last = group[group.length - 1];
  return bounded(window, pattern, group, h1, h2, l1, l2, {
    parts: [strength(fall(h1, h2), MIN_MOVE), strength(fall(l1, l2), MIN_MOVE)],
    ratioOk: (ratio) => ratio >= PARALLEL_LO && ratio <= PARALLEL_HI,
    breakAt: crossLine(window.closes, last.index + 1, l1.index, l1.price, l2.index, l2.price, { above: false }),
    neck: [...neck(window, l1, l2), ...neck(window, h1, h2)],
  });
};

const fours: Record<string, FourRule> = {
  ascending_triangle: ascending,
  descending_triangle: descending,
  symmetrical_triangle: symmetrical,
  rising_wedge: risingWedge,
  falling_wedge: fallingWedge,
  rectangle,
  broadening,
  ascending_channel: ascendingChannel,
  descending_channel: descendingChannel,
};

function* swingSequences(swings: Swing[], kinds: readonly string[]): Generator<readonly Swing[]> {
  const width = kinds.length;
  for (let i = 0; i <= swings.length - width; i += 1) {
    const group = swings.slice(i, i + width);
    if (group.some((item, idx) => item.kind !== kinds[idx])) continue;
    if (group.some((item, pos) => pos < width - 1 && item.index >= group[pos + 1].index)) continue;
    yield group;
  }
}

function impulse(window: Window, swings: Swing[], options: { bull: boolean; pennant: boolean }): NamedHit[] {
  const kinds = options.bull
    ? (["low", "high", "low", "high", "low"] as const)
    : (["high", "low", "high", "low", "high"] as const);
  const pattern = options.bull
    ? options.pennant
      ? "bull_pennant"
      : "bull_flag"
    : options.pennant
      ? "bear_pennant"
      : "bear_flag";
  const roles = options.bull ? ["base", "pole", "low", "high", "low"] : ["pole", "base", "high", "low", "high"];
  const found: NamedHit[] = [];
  const closes = window.closes;
  for (const group of swingSequences(alternating(swings), kinds)) {
    let polePx: number;
    let pole: number;
    let span: number;
    let upperA: Swing;
    let upperB: Swing;
    let lowerA: Swing;
    let lowerB: Swing;
    let driftUpper: number;
    let driftLower: number;
    let retrace: number;
    let held: boolean;
    if (options.bull) {
      const [base, top, low1, high2, low2] = group;
      polePx = top.price - base.price;
      pole = base.price > 0 ? polePx / base.price : 0;
      span = top.index - base.index;
      upperA = top;
      upperB = high2;
      lowerA = low1;
      lowerB = low2;
      driftUpper = fall(top, high2);
      driftLower = fall(low1, low2);
      retrace = polePx > 0 ? (top.price - Math.min(low1.price, low2.price)) / polePx : 1;
      held = Math.min(low1.price, low2.price) > base.price;
    } else {
      const [top, base, high1, low2, high2] = group;
      polePx = top.price - base.price;
      pole = top.price > 0 ? polePx / top.price : 0;
      span = base.index - top.index;
      upperA = high1;
      upperB = high2;
      lowerA = base;
      lowerB = low2;
      driftUpper = options.pennant ? fall(high1, high2) : rise(high1, high2);
      driftLower = rise(base, low2);
      retrace = polePx > 0 ? (Math.max(high1.price, high2.price) - base.price) / polePx : 1;
      held = Math.max(high1.price, high2.price) < top.price;
    }
    if (pole < POLE_MIN || span < SWING_BARS + 1 || span > POLE_MAX_BARS || !held) continue;
    if (retrace <= 0 || retrace > FLAG_RETRACE_MAX) continue;

    let parts: (number | null)[];
    let ratioOk: (ratio: number) => boolean;
    if (options.pennant) {
      if (options.bull) {
        parts = [strength(pole, POLE_MIN), strength(fall(group[1], group[3]), MIN_MOVE), strength(rise(group[2], group[4]), MIN_MOVE)];
      } else {
        parts = [strength(pole, POLE_MIN), strength(fall(group[2], group[4]), MIN_MOVE), strength(rise(group[1], group[3]), MIN_MOVE)];
      }
      ratioOk = (ratio) => ratio <= CONVERGE_MAX;
    } else {
      if (Math.min(driftUpper, driftLower) < FLAG_DRIFT_MIN) continue;
      parts = [strength(pole, POLE_MIN), strength(Math.min(driftUpper, driftLower), FLAG_DRIFT_MIN)];
      ratioOk = (ratio) => ratio >= PARALLEL_LO && ratio <= PARALLEL_HI;
    }
    const ratio = gapRatio(upperA, upperB, lowerA, lowerB);
    if (ratio == null || !ratioOk(ratio) || parts.some((part) => part == null)) continue;
    const last = group[group.length - 1];
    let breakAt: number | null;
    let neckPts: readonly (readonly [string, number])[];
    if (options.bull) {
      breakAt = crossLine(closes, last.index + 1, upperA.index, upperA.price, upperB.index, upperB.price, { above: true });
      neckPts = [...neck(window, upperA, upperB), ...neck(window, lowerA, lowerB)];
    } else {
      breakAt = crossLine(closes, last.index + 1, lowerA.index, lowerA.price, lowerB.index, lowerB.price, { above: false });
      neckPts = [...neck(window, lowerA, lowerB), ...neck(window, upperA, upperB)];
    }
    const state = outcome(closes.length, last.index, breakAt);
    if (state == null) continue;
    const scored = parts as number[];
    const score = scored.reduce((sum, part) => sum + part, 0) / scored.length;
    found.push(structureHit(pattern, score, state, window, roles, group, neckPts, last.index));
  }
  return found;
}

function triple(window: Window, swings: Swing[], options: { top: boolean }): NamedHit[] {
  const kinds = options.top
    ? (["high", "low", "high", "low", "high"] as const)
    : (["low", "high", "low", "high", "low"] as const);
  const pattern = options.top ? "triple_top" : "triple_bottom";
  const roles = options.top
    ? ["high", "trough", "high", "trough", "high"]
    : ["low", "peak", "low", "peak", "low"];
  const found: NamedHit[] = [];
  for (const group of swingSequences(alternating(swings), kinds)) {
    const peaks = [group[0], group[2], group[4]];
    const mids = [group[1], group[3]];
    const prices = peaks.map((swing) => swing.price);
    const high = Math.max(...prices);
    const low = Math.min(...prices);
    const even = pairEvenness(high, low);
    if (even == null || high <= 0) continue;
    let depth: number;
    let lineA: Swing;
    let lineB: Swing;
    let above: boolean;
    if (options.top) {
      depth = Math.min(...mids.map((mid) => (low - mid.price) / low));
      [lineA, lineB] = mids;
      above = false;
    } else {
      depth = Math.min(...mids.map((mid) => (mid.price - high) / mid.price));
      [lineA, lineB] = mids;
      above = true;
    }
    if (depth < MIN_MOVE) continue;
    const last = group[group.length - 1];
    const breakAt = crossLine(window.closes, last.index + 1, lineA.index, lineA.price, lineB.index, lineB.price, { above });
    const state = outcome(window.closes.length, last.index, breakAt);
    if (state == null) continue;
    const deep = strength(depth, MIN_MOVE);
    if (deep == null) continue;
    found.push(structureHit(pattern, (even + deep) / 2, state, window, roles, group, neck(window, lineA, lineB), last.index));
  }
  return found;
}

function nearCount(values: number[], index: number, options: { below?: number; above?: number }): number {
  const start = Math.max(0, index - 18);
  const stop = Math.min(values.length, index + 19);
  let count = 0;
  for (let i = start; i < stop; i += 1) {
    if (options.below != null && values[i] <= options.below) count += 1;
    else if (options.above != null && values[i] >= options.above) count += 1;
  }
  return count;
}

function rounding(window: Window, swings: Swing[], options: { top: boolean }): NamedHit[] {
  const n = window.closes.length;
  const pattern = options.top ? "rounding_top" : "rounding_bottom";
  const lo = Math.floor(n * 0.25);
  const hi = Math.floor(n * 0.7);
  const found: NamedHit[] = [];
  for (const extreme of swings) {
    if (extreme.kind !== (options.top ? "high" : "low")) continue;
    if (extreme.index < lo || extreme.index > hi) continue;
    let lip: Swing;
    let depthPx: number;
    let depth: number;
    let right: Swing;
    let recover: number;
    let band: number;
    let wide: boolean;
    let retest: boolean;
    let breakAt: number | null;
    let neckPts: readonly (readonly [string, number])[];
    let roles: string[];
    let group: readonly Swing[];
    if (options.top) {
      const lips = swings.filter((swing) => swing.kind === "low" && swing.index < extreme.index - 10);
      if (lips.length === 0) continue;
      lip = lips.reduce((best, swing) => (swing.price < best.price || (swing.price === best.price && swing.index > best.index) ? swing : best));
      if (extreme.price <= 0) continue;
      depthPx = extreme.price - lip.price;
      depth = depthPx / extreme.price;
      const rights = swings.filter((swing) => swing.kind === "low" && swing.index > extreme.index + 10);
      if (rights.length === 0 || depthPx <= 0) continue;
      right = rights.reduce((best, swing) => (swing.price < best.price || (swing.price === best.price && swing.index > best.index) ? swing : best));
      recover = (extreme.price - right.price) / depthPx;
      band = extreme.price - ROUND_NEAR * depthPx;
      wide = nearCount(window.highs, extreme.index, { above: band }) >= ROUND_NEAR_BARS;
      retest = swings.some(
        (swing) =>
          swing.kind === "high" && swing.index > extreme.index + 5 && swing.price >= band && swing.index !== extreme.index,
      );
      breakAt = crossLevel(window.closes, right.index + 1, lip.price, { above: false });
      neckPts = levelLine(window, lip, lip.price);
      roles = ["lip", "top", "lip"];
      group = [lip, extreme, right];
    } else {
      const lips = swings.filter((swing) => swing.kind === "high" && swing.index < extreme.index - 10);
      if (lips.length === 0) continue;
      lip = lips.reduce((best, swing) => (swing.price > best.price || (swing.price === best.price && swing.index > best.index) ? swing : best));
      if (lip.price <= 0) continue;
      depthPx = lip.price - extreme.price;
      depth = depthPx / lip.price;
      const rights = swings.filter((swing) => swing.kind === "high" && swing.index > extreme.index + 10);
      if (rights.length === 0 || depthPx <= 0) continue;
      right = rights.reduce((best, swing) => (swing.price > best.price || (swing.price === best.price && swing.index > best.index) ? swing : best));
      recover = (right.price - extreme.price) / depthPx;
      band = extreme.price + ROUND_NEAR * depthPx;
      wide = nearCount(window.lows, extreme.index, { below: band }) >= ROUND_NEAR_BARS;
      retest = swings.some((swing) => swing.kind === "low" && swing.index > extreme.index + 5 && swing.price <= band);
      breakAt = crossLevel(window.closes, right.index + 1, lip.price, { above: true });
      neckPts = levelLine(window, lip, lip.price);
      roles = ["lip", "bottom", "lip"];
      group = [lip, extreme, right];
    }
    if (depth < ROUND_DEPTH_MIN || depth > 0.6 || recover < 0.6 || !wide || retest) continue;
    const state = outcome(n, right.index, breakAt);
    if (state == null) continue;
    const score = strength(depth, ROUND_DEPTH_MIN);
    if (score == null) continue;
    found.push(structureHit(pattern, score, state, window, roles, group, neckPts, right.index));
  }
  return found;
}

function cupAndHandle(window: Window, swings: Swing[]): NamedHit[] {
  const n = window.closes.length;
  if (n <= CUP_MIN_SPAN) return [];
  const found: NamedHit[] = [];
  for (const bottom of swings) {
    if (bottom.kind !== "low" || bottom.index < Math.floor(n * 0.25) || bottom.index > Math.floor(n * 0.8)) continue;
    const before = swings.filter((swing) => swing.kind === "high" && swing.index < bottom.index - 15);
    const after = swings.filter((swing) => swing.kind === "high" && swing.index > bottom.index + 15);
    if (before.length === 0 || after.length === 0) continue;
    const left = before.reduce((best, swing) => (swing.price > best.price || (swing.price === best.price && swing.index > best.index) ? swing : best));
    for (const right of after) {
      if (right.index - left.index < CUP_MIN_SPAN) continue;
      const gap = pairGap(left.price, right.price);
      if (gap == null || gap > PAIR_TOLERANCE || left.price <= 0) continue;
      const depthPx = left.price - bottom.price;
      const depth = depthPx / left.price;
      if (depth < CUP_DEPTH_MIN || depth > CUP_DEPTH_MAX) continue;
      const handles = swings.filter((swing) => swing.kind === "low" && swing.index > right.index + SWING_BARS);
      if (handles.length === 0) continue;
      const handle = handles.reduce((best, swing) => (swing.price < best.price || (swing.price === best.price && swing.index > best.index) ? swing : best));
      const drop = right.price - handle.price;
      if (drop <= 0 || drop > HANDLE_DEPTH_MAX * depthPx) continue;
      if (handle.price < bottom.price + 0.5 * depthPx) continue;
      const band = bottom.price + ROUND_NEAR * depthPx;
      if (nearCount(window.lows, bottom.index, { below: band }) < ROUND_NEAR_BARS) continue;
      if (
        swings.some(
          (swing) =>
            swing.kind === "low" &&
            swing.index < right.index &&
            swing.index !== bottom.index &&
            Math.abs(swing.index - bottom.index) > 8 &&
            swing.price <= band,
        )
      )
        continue;
      const lip = left.price > right.price ? left.price : right.price;
      const breakAt = crossLevel(window.closes, handle.index + 1, lip, { above: true });
      const state = outcome(n, handle.index, breakAt);
      if (state == null) continue;
      const even = pairEvenness(left.price, right.price);
      const deep = strength(depth, CUP_DEPTH_MIN);
      if (even == null || deep == null) continue;
      const group = [left, bottom, right, handle] as const;
      found.push(
        structureHit(
          "cup_and_handle",
          (even + deep) / 2,
          state,
          window,
          ["lip", "bottom", "lip", "handle"],
          group,
          levelLine(window, left, lip),
          handle.index,
        ),
      );
    }
  }
  return found;
}

function depth(high: Swing, low: Swing): number | null {
  if (high.price <= 0 || low.price >= high.price) return null;
  return (high.price - low.price) / high.price;
}

function contractionPairs(swings: Swing[]): [Swing, Swing][] {
  const alt = alternating(swings);
  const pairs: [Swing, Swing][] = [];
  let index = 0;
  while (index < alt.length - 1) {
    const high = alt[index];
    const low = alt[index + 1];
    if (high.kind === "high" && low.kind === "low" && high.price > low.price) {
      pairs.push([high, low]);
      index += 2;
      continue;
    }
    index += 1;
  }
  return pairs;
}

function shrinkScore(previous: number, current: number): number | null {
  if (previous <= 0 || current <= 0 || current > previous * VCP_TIGHTER) return null;
  const shrink = 1 - current / previous;
  if (shrink >= 0.5) return 1;
  const floorShrink = 1 - VCP_TIGHTER;
  const span = 0.5 - floorShrink;
  const raw = SCORE_FLOOR + ((shrink - floorShrink) / span) * (1 - SCORE_FLOOR);
  return Math.min(1, Math.max(SCORE_FLOOR, raw));
}

function priorFloor(window: Window, swings: Swing[], first: Swing): number | null {
  const earlier = swings.filter((swing) => swing.kind === "low" && swing.index < first.index).map((swing) => swing.price);
  if (earlier.length > 0) return Math.min(...earlier);
  if (first.index <= 0) return null;
  return Math.min(...window.lows.slice(0, first.index));
}

function vcpGroup(window: Window, swings: Swing[], pairs: [Swing, Swing][]): NamedHit | null {
  const highs = pairs.map(([high]) => high);
  const lows = pairs.map(([, low]) => low);
  const depths = pairs.map(([high, low]) => depth(high, low));
  if (depths.some((d) => d == null)) return null;
  const sized = depths.filter((d): d is number => d != null);
  if (sized[0] < VCP_FIRST_MIN || sized[0] > VCP_FIRST_MAX || sized[sized.length - 1] > VCP_LAST_MAX) return null;
  if (highs.slice(1).some((h, idx) => h.price >= highs[idx].price)) return null;
  if (lows.slice(1).some((l, idx) => l.price <= lows[idx].price)) return null;
  if (lows[lows.length - 1].index - highs[0].index < VCP_MIN_SPAN) return null;
  const steps = sized.slice(0, -1).map((prev, idx) => shrinkScore(prev, sized[idx + 1]));
  if (steps.some((step) => step == null)) return null;
  const prior = priorFloor(window, swings, highs[0]);
  if (prior == null || prior <= 0 || (highs[0].price - prior) / prior < VCP_ADVANCE_MIN) return null;
  const last = lows[lows.length - 1];
  const pivot = highs[highs.length - 1].price;
  const breakAt = crossLevel(window.closes, last.index + 1, pivot, { above: true });
  const state = outcome(window.closes.length, last.index, breakAt);
  if (state == null) return null;
  const group = pairs.flatMap((pair) => pair);
  const roles = group.map((swing) => swing.kind);
  const scored = steps.filter((step): step is number => step != null);
  return structureHit(
    "volatility_contraction",
    scored.reduce((a, b) => a + b, 0) / scored.length,
    state,
    window,
    roles,
    group,
    levelLine(window, highs[highs.length - 1], pivot),
    last.index,
  );
}

function volatilityContraction(window: Window, swings: Swing[]): NamedHit[] {
  const pairs = contractionPairs(swings);
  const found: NamedHit[] = [];
  for (const count of [3, 4] as const) {
    if (pairs.length < count) continue;
    for (let start = 0; start <= pairs.length - count; start += 1) {
      const hit = vcpGroup(window, swings, pairs.slice(start, start + count));
      if (hit != null) found.push(hit);
    }
  }
  if (found.length === 0) return [];
  found.sort((a, b) => (a.last_index !== b.last_index ? a.last_index - b.last_index : a.swings.points.length !== b.swings.points.length ? a.swings.points.length - b.swings.points.length : a.score - b.score));
  return [found[found.length - 1]];
}

export function detectStructure(pattern: string, window: Window, swings: Swing[]): NamedHit[] {
  if (pattern in fours) return four(window, swings, pattern, fours[pattern]);
  if (pattern === "bull_flag") return impulse(window, swings, { bull: true, pennant: false });
  if (pattern === "bear_flag") return impulse(window, swings, { bull: false, pennant: false });
  if (pattern === "bull_pennant") return impulse(window, swings, { bull: true, pennant: true });
  if (pattern === "bear_pennant") return impulse(window, swings, { bull: false, pennant: true });
  if (pattern === "triple_top") return triple(window, swings, { top: true });
  if (pattern === "triple_bottom") return triple(window, swings, { top: false });
  if (pattern === "rounding_bottom") return rounding(window, swings, { top: false });
  if (pattern === "rounding_top") return rounding(window, swings, { top: true });
  if (pattern === "cup_and_handle") return cupAndHandle(window, swings);
  if (pattern === "volatility_contraction") return volatilityContraction(window, swings);
  throw new Error(pattern);
}
import { register, type ScanSpec } from "./registry";
import type { Window } from "./windows";

export type Hit = {
  ticker: string;
  score: number;
  window_start: string;
  window_end: string;
  state?: string | null;
  swings?: SwingsPayload | null;
  pattern?: string | null;
};

export type SwingPoint = { role: string; date: string; price: number };
export type NecklinePoint = { date: string; price: number };

export type SwingsPayload = {
  pattern: string;
  points: SwingPoint[];
  neckline: NecklinePoint[];
  confirmed_on?: string;
};

export type MethodResult = {
  hits: Hit[];
  compared_count: number;
  reference_compared: boolean;
  errors: readonly (readonly [string, string, string])[];
};

function minmax(closes: number[]): number[] | null {
  if (closes.length === 0) return null;
  const lo = Math.min(...closes);
  const hi = Math.max(...closes);
  if (hi === lo) return null;
  const span = hi - lo;
  return closes.map((value) => (value - lo) / span);
}

export function pearson(left: number[], right: number[]): number | null {
  const n = left.length;
  if (n === 0 || n !== right.length) return null;
  const meanLeft = left.reduce((a, b) => a + b, 0) / n;
  const meanRight = right.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let varLeft = 0;
  let varRight = 0;
  for (let i = 0; i < n; i += 1) {
    const da = left[i] - meanLeft;
    const db = right[i] - meanRight;
    num += da * db;
    varLeft += da * da;
    varRight += db * db;
  }
  if (varLeft === 0 || varRight === 0) return null;
  return num / Math.sqrt(varLeft * varRight);
}

export const scoreLookalike = register("lookalike")(function scoreLookalike(
  spec: ScanSpec,
  windows: Record<string, Window>,
): MethodResult {
  const reference = String(spec.reference ?? "").toUpperCase();
  const minScore = Number(spec.min_score ?? 0.85);
  const topK = Number(spec.top_k ?? 20);
  const ref = windows[reference];
  const refNorm = ref != null ? minmax(ref.closes) : null;
  if (ref == null || refNorm == null) {
    return { hits: [], compared_count: 0, reference_compared: false, errors: [] };
  }

  let compared = 0;
  const ranked: { score: number; ticker: string; window: Window }[] = [];
  const errors: (readonly [string, string, string])[] = [];
  for (const ticker of Object.keys(windows).sort()) {
    if (ticker === reference) continue;
    try {
      const window = windows[ticker];
      const norm = minmax(window.closes);
      if (norm == null || norm.length !== refNorm.length) continue;
      compared += 1;
      const score = pearson(refNorm, norm);
      if (score == null || score < minScore) continue;
      ranked.push({ score, ticker, window });
    } catch (exc) {
      const message = `${exc instanceof Error ? exc.constructor.name : "Error"}: ${exc}`;
      errors.push([ticker, "lookalike", message.slice(0, 300)]);
    }
  }
  ranked.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.ticker.localeCompare(b.ticker)));
  const hits = ranked.slice(0, Math.max(topK, 0)).map(({ score, ticker, window }) => ({
    ticker,
    score,
    window_start: window.window_start,
    window_end: window.window_end,
  }));
  return { hits, compared_count: compared, reference_compared: true, errors };
});
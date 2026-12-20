import { PATTERN_GUIDE } from "../patterns/catalog";

export type NamedHitCount = {
  ticker: string;
  pattern?: string | null;
  state?: string | null;
};

export type PatternMatchSummary = {
  id: string;
  name: string;
  forming: number;
  confirmed: number;
  total: number;
};

export const MATCH_PAGE_SIZE = 20;

export type NamedHitOrder = {
  ticker: string;
  score: number;
  pattern?: string | null;
  run_id?: number | null;
  volume?: number | null;
  volume_avg?: number | null;
  watchlist?: boolean | null;
};

function namedSortVolume(hit: NamedHitOrder): number {
  if (typeof hit.volume_avg === "number") return hit.volume_avg;
  return typeof hit.volume === "number" ? hit.volume : -1;
}

/** Pinned watchlist names first, then higher 3-session average volume, then ticker. */
export function orderNamedHits<T extends NamedHitOrder>(hits: readonly T[]): T[] {
  return [...hits].sort((a, b) => {
    const fav = Number(Boolean(b.watchlist)) - Number(Boolean(a.watchlist));
    if (fav !== 0) return fav;
    const volA = namedSortVolume(a);
    const volB = namedSortVolume(b);
    if (volA !== volB) return volB - volA;
    const ticker = a.ticker.localeCompare(b.ticker);
    if (ticker !== 0) return ticker;
    return (a.pattern ?? "").localeCompare(b.pattern ?? "");
  });
}

export type LookalikeScore = {
  ticker: string;
  score: number;
};

/** Highest score first, then ticker. The summary chart uses this list before the ticker filter. */
export function orderLookalikeHits<T extends LookalikeScore>(hits: readonly T[]): T[] {
  return [...hits].sort((a, b) => {
    if (a.score !== b.score) return b.score - a.score;
    return a.ticker.localeCompare(b.ticker);
  });
}

/** Applied look-alike ticker filter. An empty ticker keeps every hit. */
export function filterLookalikeHits<T extends { ticker: string }>(hits: readonly T[], ticker: string): T[] {
  const query = ticker.trim().toUpperCase();
  if (!query) return [...hits];
  return hits.filter((hit) => hit.ticker.toUpperCase().includes(query));
}

export const LOOKALIKE_CHART_LIMIT = 8;

/** Count and score spread of the full look-alike list, plus the top of that list for the chart. */
export function summarizeLookalikeHits(hits: readonly LookalikeScore[], limit = LOOKALIKE_CHART_LIMIT) {
  const ordered = orderLookalikeHits(hits);
  const scores = ordered.map((hit) => hit.score);
  return {
    count: ordered.length,
    min: scores.length ? scores[scores.length - 1] : null,
    max: scores.length ? scores[0] : null,
    top: ordered.slice(0, limit),
  };
}

/** Applied match filter. An empty pattern, ticker, and state keeps every hit in this list. */
export function filterNamedHits<T extends { ticker: string; pattern?: string | null; state?: string | null }>(
  hits: readonly T[],
  filter: { pattern: string; ticker: string; state?: string },
): T[] {
  const pattern = filter.pattern.trim();
  const ticker = filter.ticker.trim().toUpperCase();
  const state = (filter.state ?? "all").trim().toLowerCase();
  return hits.filter((hit) => {
    if (pattern && (hit.pattern ?? "") !== pattern) return false;
    if (ticker && !hit.ticker.toUpperCase().includes(ticker)) return false;
    if ((state === "forming" || state === "confirmed") && (hit.state ?? "") !== state) return false;
    return true;
  });
}

/** Counts the full combined named-hit list. One symbol and pattern is one hit. */
export function summarizeNamedHits(hits: readonly NamedHitCount[]): PatternMatchSummary[] {
  const seen = new Set<string>();
  const counts = new Map<string, { forming: number; confirmed: number }>();
  for (const hit of hits) {
    const id = hit.pattern?.trim();
    const ticker = hit.ticker?.trim();
    if (!id || !ticker) continue;
    const key = `${id}\0${ticker}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const row = counts.get(id) ?? { forming: 0, confirmed: 0 };
    if (hit.state === "forming") row.forming += 1;
    else if (hit.state === "confirmed") row.confirmed += 1;
    counts.set(id, row);
  }

  const guide = new Map(PATTERN_GUIDE.map((row) => [row.id, row]));
  return [...counts.entries()]
    .map(([id, row]) => ({
      id,
      name: guide.get(id)?.name ?? id,
      forming: row.forming,
      confirmed: row.confirmed,
      total: row.forming + row.confirmed,
    }))
    .filter((row) => row.total > 0)
    .sort((a, b) => {
      const rankA = guide.get(a.id)?.rank ?? 0;
      const rankB = guide.get(b.id)?.rank ?? 0;
      if (rankA !== rankB) return rankB - rankA;
      return a.name.localeCompare(b.name);
    });
}

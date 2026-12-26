import { and, asc, desc, eq, inArray, like, or, sql } from "drizzle-orm";
import { getDb } from "../db/client.js";
import { companyCache, dailyBar, quoteSnapshot, symbol, userWatchlistItem } from "../db/schema.js";

const ICT_OFFSET = 7 * 60;

export function sessionToday(): string {
  const now = new Date(Date.now() + ICT_OFFSET * 60 * 1000);
  return now.toISOString().slice(0, 10);
}

export function changePct(last: number | null, prev: number | null): number | null {
  if (last == null || prev == null || prev === 0) return null;
  return ((last - prev) / prev) * 100;
}

function industryAndCap(payload: unknown): { industry: string | null; marketCap: number | null } {
  if (!payload || typeof payload !== "object") return { industry: null, marketCap: null };
  const p = payload as Record<string, unknown>;
  let profile = p.profile;
  let row: Record<string, unknown> | null = null;
  if (profile && typeof profile === "object" && !Array.isArray(profile)) row = profile as Record<string, unknown>;
  if (Array.isArray(profile)) row = (profile.find((x) => x && typeof x === "object") as Record<string, unknown>) ?? null;
  const sector = row?.sector;
  const industry = typeof sector === "string" && sector.trim() ? sector.trim() : null;
  const raw = row?.market_cap;
  const marketCap = typeof raw === "number" ? raw : raw != null && !Number.isNaN(Number(raw)) ? Number(raw) : null;
  return { industry, marketCap };
}

export async function lastAndPrev(ticker: string): Promise<{ last: number | null; prev: number | null; volume: number | null }> {
  const db = getDb();
  const [snap] = await db.select().from(quoteSnapshot).where(eq(quoteSnapshot.ticker, ticker)).limit(1);
  const bars = await db
    .select()
    .from(dailyBar)
    .where(eq(dailyBar.ticker, ticker))
    .orderBy(desc(dailyBar.date))
    .limit(2);
  const today = sessionToday();
  let last: number | null = null;
  let prev: number | null = null;
  let volume: number | null = bars[0]?.volume ?? null;
  if (snap) {
    last = snap.last;
    if (bars[0]?.date === today) prev = bars[1]?.close ?? null;
    else prev = bars[0]?.close ?? null;
  } else if (bars.length) {
    last = bars[0].close;
    prev = bars[1]?.close ?? null;
  }
  return { last, prev, volume };
}

export async function userWatchlist(userId: string): Promise<Set<string>> {
  const rows = await getDb()
    .select()
    .from(userWatchlistItem)
    .where(eq(userWatchlistItem.userId, userId))
    .orderBy(asc(userWatchlistItem.position));
  return new Set(rows.map((r) => r.ticker));
}

export async function listSymbols(opts: {
  userId: string;
  type: string;
  board?: string;
  q?: string;
  watchlistOnly?: boolean;
  limit: number;
  offset: number;
}) {
  const db = getDb();
  const pinned = await userWatchlist(opts.userId);
  const types = opts.type === "all" ? ["stock", "etf", "index", "bond"] : opts.type.split(",").map((t) => t.trim());
  const filters = [inArray(symbol.type, types)];
  if (opts.board) {
    const code = opts.board.toUpperCase();
    filters.push(code === "UPCOM" ? inArray(symbol.board, ["UPCOM", "UPX"]) : eq(symbol.board, code));
  }
  if (opts.q?.trim()) {
    const frag = `%${opts.q.trim().toUpperCase()}%`;
    const qFilter = or(like(symbol.ticker, frag), like(symbol.name, frag));
    if (qFilter) filters.push(qFilter);
  }
  if (opts.watchlistOnly) {
    const list = [...pinned];
    if (!list.length) return { total: 0, items: [] as object[] };
    filters.push(inArray(symbol.ticker, list));
  }
  const where = and(...filters);
  const [{ count }] = await db.select({ count: sql<number>`count(*)` }).from(symbol).where(where);
  const rows = await db.select().from(symbol).where(where).orderBy(asc(symbol.ticker)).limit(opts.limit).offset(opts.offset);
  const tickers = rows.map((r) => r.ticker);
  const facts = new Map<string, { industry: string | null; marketCap: number | null }>();
  if (tickers.length) {
    const caches = await db.select().from(companyCache).where(inArray(companyCache.ticker, tickers));
    for (const c of caches) facts.set(c.ticker, industryAndCap(c.payload));
  }
  const items = [];
  for (const row of rows) {
    const { last, prev, volume } = await lastAndPrev(row.ticker);
    const fact = facts.get(row.ticker) ?? { industry: null, marketCap: null };
    items.push({
      ticker: row.ticker,
      name: row.name,
      board: row.board,
      type: row.type,
      listed: row.listed,
      last,
      change: changePct(last, prev),
      volume,
      industry: fact.industry,
      market_cap: fact.marketCap,
      watchlist: pinned.has(row.ticker),
    });
  }
  return { total: Number(count), items };
}
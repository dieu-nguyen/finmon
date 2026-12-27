import type { RowDataPacket } from "mysql2";
import { getPool } from "../db/client.js";

const TYPES = new Set(["stock", "etf", "index", "bond"]);
const PAGE_MAX = 50;
const FACT_SESSIONS = 3;

export function sessionToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function changePct(last: number | null, prev: number | null): number | null {
  if (last == null || prev == null || prev === 0) return null;
  return ((last - prev) / prev) * 100;
}

function placeholders(n: number): string {
  return Array.from({ length: n }, () => "?").join(",");
}

function parsePayload(raw: unknown): unknown {
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return raw;
}

function profileRow(payload: unknown): Record<string, unknown> {
  if (!payload || typeof payload !== "object") return {};
  const profile = (payload as Record<string, unknown>).profile;
  if (profile && typeof profile === "object" && !Array.isArray(profile)) return profile as Record<string, unknown>;
  if (Array.isArray(profile)) {
    const first = profile.find((x) => x && typeof x === "object");
    if (first) return first as Record<string, unknown>;
  }
  return {};
}

export type CompanyFacts = { industry: string | null; market_cap: number | null };

export function industryAndCap(payload: unknown): CompanyFacts {
  const row = profileRow(parsePayload(payload));
  const sector = row.sector;
  const industry = typeof sector === "string" && sector.trim() ? sector.trim() : null;
  const raw = row.market_cap;
  let market_cap: number | null = null;
  if (typeof raw === "number" && Number.isFinite(raw)) market_cap = raw;
  else if (typeof raw === "string" && raw.trim() && Number.isFinite(Number(raw))) market_cap = Number(raw);
  return { industry, market_cap };
}

export async function companyFacts(tickers: string[]): Promise<Map<string, CompanyFacts>> {
  const unique = [...new Set(tickers.filter(Boolean))];
  const out = new Map<string, CompanyFacts>();
  if (!unique.length) return out;
  const [rows] = await getPool().query<RowDataPacket[]>(
    `SELECT ticker, payload FROM company_cache WHERE ticker IN (${placeholders(unique.length)})`,
    unique,
  );
  for (const r of rows) out.set(String(r.ticker), industryAndCap(r.payload));
  return out;
}

export type QuoteFacts = {
  last: number | null;
  change: number | null;
  volume: number | null;
  volume_avg: number | null;
};

/** Last, change vs the previous session close, newest volume, and the average volume of the 3 newest bars. */
export async function quoteFacts(tickers: string[]): Promise<Map<string, QuoteFacts>> {
  const unique = [...new Set(tickers.filter(Boolean))];
  const out = new Map<string, QuoteFacts>();
  if (!unique.length) return out;
  const pool = getPool();
  const [snaps] = await pool.query<RowDataPacket[]>(
    `SELECT ticker, last FROM quote_snapshot WHERE ticker IN (${placeholders(unique.length)})`,
    unique,
  );
  const snapBy = new Map(snaps.map((r) => [String(r.ticker), Number(r.last)]));
  // One indexed ORDER BY date DESC LIMIT per ticker; a single grouped query would filesort each history.
  const union = unique
    .map(() => "(SELECT ticker, `date`, close, volume FROM daily_bar WHERE ticker = ? ORDER BY `date` DESC LIMIT ?)")
    .join(" UNION ALL ");
  const params: unknown[] = [];
  for (const t of unique) params.push(t, FACT_SESSIONS);
  const [bars] = await pool.query<RowDataPacket[]>(union, params);
  const grouped = new Map<string, { date: string; close: number; volume: number }[]>();
  for (const r of bars) {
    const list = grouped.get(String(r.ticker)) ?? [];
    list.push({ date: String(r.date), close: Number(r.close), volume: Number(r.volume) });
    grouped.set(String(r.ticker), list);
  }
  const today = sessionToday();
  for (const t of unique) {
    const list = (grouped.get(t) ?? []).sort((a, b) => b.date.localeCompare(a.date));
    const volume = list[0]?.volume ?? null;
    const volume_avg = list.length ? list.reduce((s, b) => s + b.volume, 0) / list.length : null;
    let last: number | null;
    let prev: number | null;
    const snap = snapBy.get(t);
    if (snap != null) {
      last = snap;
      prev = list[0]?.date === today ? (list[1]?.close ?? null) : (list[0]?.close ?? null);
    } else {
      last = list[0]?.close ?? null;
      prev = list[1]?.close ?? null;
    }
    out.set(t, { last, change: changePct(last, prev), volume, volume_avg });
  }
  return out;
}

export async function userWatchlist(userId: string): Promise<Set<string>> {
  const [rows] = await getPool().query<RowDataPacket[]>(
    "SELECT ticker FROM user_watchlist_item WHERE user_id = ? ORDER BY position",
    [userId],
  );
  return new Set(rows.map((r) => String(r.ticker)));
}

export type SymbolRow = {
  ticker: string;
  name: string;
  board: string;
  type: string;
  listed: boolean;
  last: number | null;
  change: number | null;
  volume: number | null;
  industry: string | null;
  market_cap: number | null;
  watchlist: boolean;
};

async function decorate(
  rows: { ticker: string; name: string; board: string; type: string; listed: unknown }[],
  pinned: Set<string>,
): Promise<SymbolRow[]> {
  const tickers = rows.map((r) => r.ticker);
  const [quotes, companies] = await Promise.all([quoteFacts(tickers), companyFacts(tickers)]);
  return rows.map((r) => {
    const q = quotes.get(r.ticker);
    const c = companies.get(r.ticker);
    return {
      ticker: r.ticker,
      name: r.name,
      board: r.board,
      type: r.type,
      listed: Boolean(r.listed),
      last: q?.last ?? null,
      change: q?.change ?? null,
      volume: q?.volume ?? null,
      industry: c?.industry ?? null,
      market_cap: c?.market_cap ?? null,
      watchlist: pinned.has(r.ticker),
    };
  });
}

export function parseTypes(raw: string): string[] | null {
  if (raw === "all") return null;
  const types = raw
    .split(",")
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  if (!types.length || types.some((t) => !TYPES.has(t))) throw Object.assign(new Error("unknown type"), { statusCode: 400 });
  return types;
}

function escapeLike(fragment: string): string {
  return fragment.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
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
  const limit = Math.min(Math.max(opts.limit, 1), PAGE_MAX);
  const offset = Math.max(opts.offset, 0);
  const where: string[] = [];
  const params: unknown[] = [];
  const types = parseTypes(opts.type);
  if (types) {
    where.push(`s.type IN (${placeholders(types.length)})`);
    params.push(...types);
  }
  if (opts.board?.trim()) {
    const code = opts.board.trim().toUpperCase();
    if (code === "UPCOM") where.push("s.board IN ('UPCOM','UPX')");
    else {
      where.push("s.board = ?");
      params.push(code);
    }
  }
  let rankSql = "";
  const rankParams: unknown[] = [];
  const query = (opts.q ?? "").trim().toUpperCase();
  if (query) {
    const escaped = escapeLike(query);
    where.push("(UPPER(s.ticker) = ? OR UPPER(s.ticker) LIKE ? OR UPPER(s.name) LIKE ?)");
    params.push(query, `${escaped}%`, `%${escaped}%`);
    rankSql = "CASE WHEN UPPER(s.ticker) = ? THEN 0 WHEN UPPER(s.ticker) LIKE ? THEN 1 ELSE 2 END, ";
    rankParams.push(query, `${escaped}%`);
  }
  if (opts.watchlistOnly) where.push("w.ticker IS NOT NULL");
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const pool = getPool();
  const [[count]] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS n FROM symbol s LEFT JOIN user_watchlist_item w ON w.ticker = s.ticker AND w.user_id = ? ${whereSql}`,
    [opts.userId, ...params],
  );
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT s.ticker, s.name, s.board, s.type, s.listed
     FROM symbol s
     LEFT JOIN user_watchlist_item w ON w.ticker = s.ticker AND w.user_id = ?
     LEFT JOIN (
       SELECT b.ticker, b.volume FROM daily_bar b
       JOIN (SELECT ticker, MAX(\`date\`) AS d FROM daily_bar GROUP BY ticker) m ON m.ticker = b.ticker AND m.d = b.date
     ) lv ON lv.ticker = s.ticker
     ${whereSql}
     ORDER BY ${rankSql}(w.ticker IS NULL), lv.volume DESC, s.ticker
     LIMIT ? OFFSET ?`,
    [opts.userId, ...params, ...rankParams, limit, offset],
  );
  const pinned = await userWatchlist(opts.userId);
  const items = await decorate(rows as never, pinned);
  return { items, total: Number(count.n), limit, offset };
}

export async function symbolRow(userId: string, ticker: string): Promise<SymbolRow | null> {
  const [rows] = await getPool().query<RowDataPacket[]>(
    "SELECT ticker, name, board, type, listed FROM symbol WHERE ticker = ?",
    [ticker],
  );
  if (!rows.length) return null;
  const pinned = await userWatchlist(userId);
  const [row] = await decorate(rows as never, pinned);
  return row;
}

export async function newestBarDate(ticker: string): Promise<string | null> {
  const [[row]] = await getPool().query<RowDataPacket[]>("SELECT MAX(`date`) AS d FROM daily_bar WHERE ticker = ?", [ticker]);
  return row?.d ? String(row.d) : null;
}

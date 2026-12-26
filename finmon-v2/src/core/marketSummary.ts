import type { RowDataPacket } from "mysql2";
import { getPool } from "../db/client.js";

const INDEX = "VNINDEX";
const VN30 = "VN30";
const SOURCES = ["dnse", "quote"];
const HOSE_TYPES = ["stock", "etf"];
const INDUSTRY_SESSIONS = 7;
const OTHER = "Other";

export type MarketSummary = {
  sessions: number;
  as_of: string | null;
  index: { close?: number; change?: number | null; change_pct?: number | null; closes: number[] };
  vn30: { close?: number; change?: number | null; change_pct?: number | null; closes: number[] };
  days: { date: string; up: number; down: number; flat: number; value: number }[];
  industry_sessions: number;
  industries: { name: string; volume: number }[];
};

function points(stored: number): number {
  return Math.round(stored / 100) / 1;
}

function asDate(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function move(last: number, previous: number | null): { change: number | null; change_pct: number | null } {
  if (previous == null) return { change: null, change_pct: null };
  const change = Math.round((last - previous) / 100) / 1;
  const change_pct = previous === 0 ? null : Math.round(((last - previous) / previous) * 10000) / 100;
  return { change, change_pct };
}

function sectorFromPayload(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const p = payload as Record<string, unknown>;
  let profile = p.profile;
  let row: Record<string, unknown> | null = null;
  if (profile && typeof profile === "object" && !Array.isArray(profile)) row = profile as Record<string, unknown>;
  if (Array.isArray(profile)) row = (profile.find((x) => x && typeof x === "object") as Record<string, unknown>) ?? null;
  const sector = row?.sector;
  return typeof sector === "string" && sector.trim() ? sector.trim() : null;
}

export async function marketSummary(sessions = 30): Promise<MarketSummary> {
  const pool = getPool();
  const [[maxRow]] = await pool.query<RowDataPacket[]>(
    "SELECT MAX(last_date) AS as_of FROM (SELECT MAX(`date`) AS last_date FROM daily_bar GROUP BY ticker) t",
  );
  const stored = maxRow?.as_of ? asDate(maxRow.as_of) : null;

  const placeholders = SOURCES.map(() => "?").join(",");
  const [calRows] = await pool.query<RowDataPacket[]>(
    `SELECT \`date\`, close FROM daily_bar WHERE ticker = ? AND source IN (${placeholders}) ORDER BY \`date\` DESC LIMIT ?`,
    [INDEX, ...SOURCES, sessions + 1],
  );
  const calendar = [...calRows].reverse().map((r) => [asDate(r.date), Number(r.close)] as const);
  const window = calendar.length > sessions ? calendar.slice(-sessions) : calendar;
  const prior = calendar.length > sessions ? calendar[calendar.length - sessions - 1] : null;

  if (!window.length) {
    return {
      sessions,
      as_of: stored,
      index: { closes: [] },
      vn30: { closes: [] },
      days: [],
      industry_sessions: 0,
      industries: [],
    };
  }

  const pairs: { session: string; prev: string | null }[] = [];
  let previous: string | null = prior ? prior[0] : null;
  for (const [day] of window) {
    pairs.push({ session: day, prev: previous });
    previous = day;
  }
  const dates = [...new Set([...pairs.map((p) => p.session), ...pairs.map((p) => p.prev).filter(Boolean)])] as string[];

  const dateList = dates.map(() => "?").join(",");
  const typeList = HOSE_TYPES.map(() => "?").join(",");
  const sessionValues: unknown[] = [];
  const unionSessions = pairs
    .map(() => "SELECT ? AS session_date, ? AS prev_date")
    .join(" UNION ALL ");
  for (const p of pairs) sessionValues.push(p.session, p.prev);

  const [countRows] = await pool.query<RowDataPacket[]>(
    `
    SELECT sess.session_date, COALESCE(SUM(CASE WHEN prev.close IS NOT NULL AND curr.close IS NOT NULL AND curr.close > prev.close THEN 1 ELSE 0 END),0) AS up,
      COALESCE(SUM(CASE WHEN prev.close IS NOT NULL AND curr.close IS NOT NULL AND curr.close < prev.close THEN 1 ELSE 0 END),0) AS down,
      COALESCE(SUM(CASE WHEN prev.close IS NOT NULL AND curr.close IS NOT NULL AND curr.close = prev.close THEN 1 ELSE 0 END),0) AS flat,
      COALESCE(SUM(curr.value),0) AS value
    FROM (${unionSessions}) sess
    LEFT JOIN (
      SELECT STRAIGHT_JOIN s.ticker, b.date, b.close, b.value
      FROM symbol s
      JOIN daily_bar b ON b.ticker = s.ticker AND b.date IN (${dateList})
      WHERE b.source IN (${placeholders}) AND s.board = 'HOSE' AND s.type IN (${typeList})
    ) curr ON curr.date = sess.session_date
    LEFT JOIN daily_bar prev ON prev.ticker = curr.ticker AND prev.date = sess.prev_date
    GROUP BY sess.session_date
    `,
    [...sessionValues, ...dates, ...SOURCES, ...HOSE_TYPES],
  );
  const counts = new Map(countRows.map((r) => [asDate(r.session_date), [Number(r.up), Number(r.down), Number(r.flat), Number(r.value)] as const]));

  const lastDay = window[window.length - 1][0];
  const lastClose = window[window.length - 1][1];
  const prevClose = window.length > 1 ? window[window.length - 2][1] : prior ? prior[1] : null;
  const prevDay = window.length > 1 ? window[window.length - 2][0] : prior ? prior[0] : null;
  const idxMove = move(lastClose, prevClose);

  const vnCloses: number[] = [];
  const [vnRows] = await pool.query<RowDataPacket[]>(
    `SELECT \`date\`, close FROM daily_bar WHERE ticker = ? AND source IN (${placeholders}) AND \`date\` IN (${window.map(() => "?").join(",")})`,
    [VN30, ...SOURCES, ...window.map((w) => w[0])],
  );
  const vnByDay = new Map(vnRows.map((r) => [asDate(r.date), Number(r.close)]));
  for (const [day] of window) {
    const c = vnByDay.get(day);
    if (c != null) vnCloses.push(points(c));
  }
  const vnLast = vnByDay.get(lastDay);
  const vnPrev = prevDay ? vnByDay.get(prevDay) : null;
  const vnMove = vnLast != null ? move(vnLast, vnPrev ?? null) : { change: null, change_pct: null };

  const industryDays = window.slice(-INDUSTRY_SESSIONS).map((w) => w[0]);
  const [volRows] = await pool.query<RowDataPacket[]>(
    `
    SELECT STRAIGHT_JOIN s.ticker, COALESCE(SUM(b.volume),0) AS total
    FROM symbol s
    JOIN daily_bar b ON b.ticker = s.ticker AND b.date IN (${industryDays.map(() => "?").join(",")})
    WHERE b.source IN (${placeholders}) AND s.board = 'HOSE' AND s.type IN (${typeList})
    GROUP BY s.ticker
    HAVING total > 0
    `,
    [...industryDays, ...SOURCES, ...HOSE_TYPES],
  );
  const tickers = volRows.map((r) => String(r.ticker));
  const sectors = new Map<string, string | null>();
  if (tickers.length) {
    const [cacheRows] = await pool.query<RowDataPacket[]>(
      `SELECT ticker, payload FROM company_cache WHERE ticker IN (${tickers.map(() => "?").join(",")})`,
      tickers,
    );
    for (const r of cacheRows) {
      sectors.set(String(r.ticker), sectorFromPayload(typeof r.payload === "string" ? JSON.parse(r.payload) : r.payload));
    }
  }
  const summed = new Map<string, number>();
  for (const r of volRows) {
    const name = sectors.get(String(r.ticker)) || OTHER;
    const v = Number(r.total) / industryDays.length;
    summed.set(name, (summed.get(name) || 0) + v);
  }
  const industries = [...summed.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name, volume]) => ({ name, volume: Math.round(volume * 100) / 100 }));

  return {
    sessions,
    as_of: stored || lastDay,
    index: {
      close: points(lastClose),
      change: idxMove.change,
      change_pct: idxMove.change_pct,
      closes: window.map((w) => points(w[1])),
    },
    vn30: {
      close: vnLast != null ? points(vnLast) : undefined,
      change: vnMove.change,
      change_pct: vnMove.change_pct,
      closes: vnCloses,
    },
    days: window.map(([day]) => {
      const c = counts.get(day) ?? [0, 0, 0, 0];
      return { date: day, up: c[0], down: c[1], flat: c[2], value: c[3] };
    }),
    industry_sessions: Math.min(INDUSTRY_SESSIONS, window.length),
    industries,
  };
}
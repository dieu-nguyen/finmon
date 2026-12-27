import type { FastifyInstance } from "fastify";
import type { RowDataPacket } from "mysql2";
import { VietcapClient } from "../../clients/vietcap.js";
import { getPool } from "../../db/client.js";
import { httpError, tickerParam, userOf } from "../http.js";
import { takeToken } from "../rateLimit.js";
import type { RequireFlag } from "./types.js";

const STATEMENTS_TTL_MS = 24 * 3600 * 1000;

type Cached = { payload: Record<string, unknown>; fetchedAt: Date | null } | null;

async function cached(ticker: string): Promise<Cached> {
  const [[row]] = await getPool().query<RowDataPacket[]>("SELECT payload, fetched_at FROM company_cache WHERE ticker = ?", [
    ticker,
  ]);
  if (!row) return null;
  const payload = typeof row.payload === "string" ? JSON.parse(row.payload) : row.payload;
  return { payload: (payload ?? {}) as Record<string, unknown>, fetchedAt: row.fetched_at ? new Date(row.fetched_at) : null };
}

function fresh(row: Cached): boolean {
  if (!row?.fetchedAt || !row.payload.statements) return false;
  const at = Date.parse(String(row.payload.statements_at ?? "")) || row.fetchedAt.getTime();
  return Date.now() - at < STATEMENTS_TTL_MS;
}

/** Statements come from VietCap on a miss; one shared bucket keeps the whole app under its rate limit. */
async function ensureStatements(ticker: string): Promise<Record<string, unknown>> {
  const row = await cached(ticker);
  if (row && fresh(row)) return row.payload;
  if (!takeToken("vietcap", 30, 60_000)) {
    if (row?.payload.statements) return row.payload;
    throw httpError(429, "company data is busy, try again shortly");
  }
  const [[sym]] = await getPool().query<RowDataPacket[]>("SELECT board FROM symbol WHERE ticker = ?", [ticker]);
  let loaded: Record<string, unknown>;
  try {
    loaded = (await new VietcapClient().loadAll(ticker, sym?.board)) as Record<string, unknown>;
  } catch (err) {
    if (row?.payload.statements) return row.payload;
    throw httpError(502, `company statements unavailable: ${err instanceof Error ? err.message : String(err)}`);
  }
  const merged = { ...(row?.payload ?? {}), ...loaded, ticker, statements_at: new Date().toISOString() };
  await getPool().query(
    `INSERT INTO company_cache (ticker, payload, fetched_at) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE payload = VALUES(payload), fetched_at = VALUES(fetched_at)`,
    [ticker, JSON.stringify(merged), new Date()],
  );
  return merged;
}

export function registerCompanyRoutes(app: FastifyInstance, requireFlag: RequireFlag) {
  app.get("/api/symbols/:ticker/company/profile", async (request) => {
    await requireFlag(userOf(request), "symbols");
    const ticker = tickerParam(request);
    const payload = (await cached(ticker))?.payload ?? {};
    return {
      ticker: payload.ticker ?? ticker,
      profile: payload.profile ?? {},
      fetched_at: payload.profile_at ?? payload.fetched_at ?? null,
    };
  });

  app.get("/api/symbols/:ticker/company/statements", async (request) => {
    await requireFlag(userOf(request), "symbols");
    const ticker = tickerParam(request);
    const payload = await ensureStatements(ticker);
    return {
      ticker: payload.ticker ?? ticker,
      statements: payload.statements ?? {},
      ratios: payload.ratios ?? {},
      fetched_at: payload.statements_at ?? payload.fetched_at ?? null,
    };
  });

  app.get("/api/symbols/:ticker/company", async (request) => {
    await requireFlag(userOf(request), "symbols");
    const ticker = tickerParam(request);
    const payload = await ensureStatements(ticker);
    return Object.keys(payload).length ? payload : { ticker, profile: {}, statements: {}, ratios: {} };
  });
}

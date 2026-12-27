import type { FastifyInstance } from "fastify";
import type { RowDataPacket } from "mysql2";
import { addDays, aggregateCandles, type Candle, chartWindow, INTERVALS, splitAggregated } from "../../core/chartBars.js";
import { atr, bollinger, ema, macd, rsi, sma, volumeMa } from "../../core/indicators.js";
import { getPool } from "../../db/client.js";
import { listSymbols, newestBarDate, symbolRow } from "../../services/symbols.js";
import { httpError, optionalDay, optionalInt, queryOf, tickerParam, userOf } from "../http.js";
import type { RequireFlag } from "./types.js";

const DEFAULT_PERIOD: Record<string, number> = { sma: 20, ema: 20, rsi: 14, bollinger: 20, atr: 14, volume_ma: 20 };

function intervalOf(raw: string | undefined): string {
  const size = (raw ?? "day").trim().toLowerCase();
  if (!INTERVALS.has(size)) throw httpError(400, "invalid interval");
  return size;
}

async function windowFor(ticker: string, q: Record<string, string | undefined>): Promise<[string, string]> {
  const months = optionalInt(q.months, "months", 1);
  const from = optionalDay(q.from, "from");
  const to = optionalDay(q.to, "to");
  const newest = months != null ? await newestBarDate(ticker) : null;
  return chartWindow(newest, from, to, months);
}

async function dailyBars(ticker: string, from: string, to: string): Promise<Candle[]> {
  const [rows] = await getPool().query<RowDataPacket[]>(
    "SELECT `date`, open, high, low, close, volume, value FROM daily_bar WHERE ticker = ? AND `date` >= ? AND `date` <= ? ORDER BY `date`",
    [ticker, from, to],
  );
  return rows as Candle[];
}

function periodArg(arg: string): number | null {
  if (!arg) return null;
  const n = Number(arg);
  if (!Number.isInteger(n) || n < 1) throw httpError(400, "invalid indicator period");
  return n;
}

function warmupPeriod(names: string): number {
  let period = 1;
  for (const part of names.split(",")) {
    const [name, arg = ""] = part.trim().toLowerCase().split(":");
    if (name === "macd") period = Math.max(period, periodArg(arg) ?? 26);
    else if (name in DEFAULT_PERIOD) period = Math.max(period, periodArg(arg) ?? DEFAULT_PERIOD[name]);
  }
  return period;
}

function clip(value: unknown, start: number): unknown {
  if (Array.isArray(value)) return value.slice(start);
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, clip(v, start)]));
}

export function registerSymbolRoutes(app: FastifyInstance, requireFlag: RequireFlag) {
  app.get("/api/symbols", async (request) => {
    const u = userOf(request);
    await requireFlag(u, "symbols");
    const q = queryOf(request);
    return listSymbols({
      userId: u.id,
      type: q.type ?? "stock",
      board: q.board,
      q: q.q,
      watchlistOnly: q.watchlist === "1" || q.watchlist === "true",
      limit: optionalInt(q.limit, "limit", 1) ?? 50,
      offset: optionalInt(q.offset, "offset") ?? 0,
    });
  });

  app.get("/api/symbols/:ticker", async (request) => {
    const u = userOf(request);
    await requireFlag(u, "symbols");
    const row = await symbolRow(u.id, tickerParam(request));
    if (!row) throw httpError(404, "unknown ticker");
    return row;
  });

  app.get("/api/symbols/:ticker/bars", async (request) => {
    await requireFlag(userOf(request), "symbols");
    const ticker = tickerParam(request);
    const q = queryOf(request);
    const size = intervalOf(q.interval);
    const [[known]] = await getPool().query<RowDataPacket[]>(
      "SELECT (EXISTS(SELECT 1 FROM symbol WHERE ticker = ?) OR EXISTS(SELECT 1 FROM daily_bar WHERE ticker = ?)) AS ok",
      [ticker, ticker],
    );
    if (!Number(known.ok)) throw httpError(404, "unknown ticker");
    const [from, to] = await windowFor(ticker, q);
    return aggregateCandles(await dailyBars(ticker, from, to), size);
  });

  app.get("/api/symbols/:ticker/indicators", async (request) => {
    await requireFlag(userOf(request), "symbols");
    const ticker = tickerParam(request);
    const q = queryOf(request);
    const names = q.names ?? "sma:20";
    const size = intervalOf(q.interval);
    const [from, to] = await windowFor(ticker, q);
    const daily = await dailyBars(ticker, addDays(from, -warmupPeriod(names) * 3), to);
    if (!daily.length) throw httpError(404, "no bars");
    const [warmup, visible] = splitAggregated(daily, from, to, size);
    if (!visible.length) throw httpError(404, "no bars");
    const bars = [...warmup, ...visible];
    const start = warmup.length;
    const closes = bars.map((b) => b.close);
    const highs = bars.map((b) => b.high);
    const lows = bars.map((b) => b.low);
    const vols = bars.map((b) => b.volume);
    const series: Record<string, unknown> = { dates: visible.map((b) => b.date) };
    for (const part of names.split(",")) {
      const raw = part.trim().toLowerCase();
      if (!raw) continue;
      const [name, arg = ""] = raw.split(":");
      const period = periodArg(arg);
      let computed: unknown;
      if (name === "sma") computed = sma(closes, period ?? 20);
      else if (name === "ema") computed = ema(closes, period ?? 20);
      else if (name === "rsi") computed = rsi(closes, period ?? 14);
      else if (name === "macd") computed = macd(closes);
      else if (name === "bollinger") computed = bollinger(closes, period ?? 20);
      else if (name === "atr") computed = atr(highs, lows, closes, period ?? 14);
      else if (name === "volume_ma") computed = volumeMa(vols, period ?? 20);
      else continue;
      series[raw] = clip(computed, start);
    }
    return series;
  });

  app.get("/api/watchlist", async (request) => {
    const [rows] = await getPool().query<RowDataPacket[]>(
      "SELECT ticker FROM user_watchlist_item WHERE user_id = ? ORDER BY position",
      [userOf(request).id],
    );
    return rows.map((r) => String(r.ticker));
  });

  app.post("/api/watchlist/:ticker", async (request) => {
    const u = userOf(request);
    const ticker = tickerParam(request);
    const row = await symbolRow(u.id, ticker);
    if (!row) throw httpError(404, "unknown ticker");
    await getPool().query(
      `INSERT IGNORE INTO user_watchlist_item (user_id, ticker, position)
       SELECT ?, ?, COALESCE(MAX(position) + 1, 0) FROM user_watchlist_item WHERE user_id = ?`,
      [u.id, ticker, u.id],
    );
    return { ...row, watchlist: true };
  });

  app.delete("/api/watchlist/:ticker", async (request) => {
    await getPool().query("DELETE FROM user_watchlist_item WHERE user_id = ? AND ticker = ?", [
      userOf(request).id,
      tickerParam(request),
    ]);
    return { status: "ok" };
  });
}

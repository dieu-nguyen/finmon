import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { marketSummary } from "../core/marketSummary.js";
import { VietcapClient } from "../clients/vietcap.js";
import type { Env } from "../config/env.js";
import { getDb } from "../db/client.js";
import {
  appConfig,
  companyCache,
  dailyBar,
  featureFlag,
  jobRequest,
  jobRun,
  patternDef,
  priceAlert,
  symbol,
  user,
  userTelegram,
  userWatchlistItem,
} from "../db/schema.js";
import { lastAndPrev, listSymbols, userWatchlist } from "../services/symbols.js";
import type { Auth } from "./auth.js";
import { flagAllows, loadFeatureFlags } from "./flags.js";
import { takeToken } from "./rateLimit.js";
import { getSessionUser, requireAdmin, requireUser } from "./session.js";

type AuthedRequest = { finmonUser: { id: string; email: string; role: string; status: string } };

export async function registerRoutes(app: FastifyInstance, auth: Auth, env: Env) {
  app.get("/api/health", async () => ({ status: "ok" }));

  app.route({
    method: ["GET", "POST"],
    url: "/api/auth/*",
    handler: async (request, reply) => {
      const url = new URL(request.url, env.BETTER_AUTH_URL);
      const headers = new Headers();
      for (const [k, v] of Object.entries(request.headers)) {
        if (v == null) continue;
        if (Array.isArray(v)) v.forEach((item) => headers.append(k, item));
        else headers.set(k, v);
      }
      const body = ["GET", "HEAD"].includes(request.method) ? undefined : JSON.stringify(request.body ?? {});
      const resp = await auth.handler(new Request(url.toString(), { method: request.method, headers, body }));
      reply.status(resp.status);
      resp.headers.forEach((value, key) => reply.header(key, value));
      const text = await resp.text();
      return reply.send(text.length ? JSON.parse(text) : null);
    },
  });

  app.post("/api/telegram/webhook", async (request, reply) => {
    const secret = request.headers["x-telegram-bot-api-secret-token"];
    if (!env.TELEGRAM_WEBHOOK_SECRET || secret !== env.TELEGRAM_WEBHOOK_SECRET) {
      return reply.status(401).send({ ok: false });
    }
    const update = request.body as { message?: { text?: string; chat?: { id: number } } };
    const text = update.message?.text ?? "";
    const chatId = update.message?.chat?.id;
    if (text.startsWith("/start ") && chatId) {
      const token = text.slice(7).trim();
      const db = getDb();
      const [row] = await db.select().from(userTelegram).where(eq(userTelegram.linkToken, token)).limit(1);
      if (row) {
        await db
          .update(userTelegram)
          .set({ chatId: String(chatId), linkedAt: new Date() })
          .where(eq(userTelegram.userId, row.userId));
      }
    }
    return { ok: true };
  });

  app.addHook("preHandler", async (request) => {
    if (!request.url.startsWith("/api/") || request.url.startsWith("/api/auth") || request.url === "/api/health") return;
    if (request.url.startsWith("/api/telegram/webhook")) return;
    const user = await requireUser(auth, request);
    if (!takeToken(`api:${user.id}`, 120, 60_000)) {
      throw Object.assign(new Error("rate limited"), { statusCode: 429 });
    }
    (request as AuthedRequest).finmonUser = user;
  });

  const requireFlag = async (user: { role: string }, key: string) => {
    const flags = await loadFeatureFlags();
    if (!flagAllows(flags, key, user.role)) throw Object.assign(new Error("feature disabled"), { statusCode: 404 });
  };

  app.get("/api/me/features", async (request) => {
    const session = await getSessionUser(auth, request);
    const role = session?.role ?? "user";
    const flags = await loadFeatureFlags();
    const keys =
      flags.size > 0
        ? [...flags.keys()]
        : ["market", "symbols", "compare", "scans", "patterns", "alerts", "gallery", "trade", "admin"];
    const features: Record<string, boolean> = {};
    for (const key of keys) features[key] = flagAllows(flags, key, role);
    return { features, role };
  });

  app.get("/api/market/summary", async (request) => {
    const u = (request as AuthedRequest).finmonUser;
    await requireFlag(u, "market");
    return marketSummary(30);
  });

  app.get("/api/symbols", async (request) => {
    const u = (request as AuthedRequest).finmonUser;
    await requireFlag(u, "symbols");
    const q = request.query as Record<string, string | undefined>;
    return listSymbols({
      userId: u.id,
      type: q.type ?? "stock",
      board: q.board,
      q: q.q,
      watchlistOnly: q.watchlist === "1",
      limit: Math.min(Number(q.limit ?? 50), 50),
      offset: Number(q.offset ?? 0),
    });
  });

  app.get("/api/symbols/:ticker", async (request) => {
    const u = (request as AuthedRequest).finmonUser;
    await requireFlag(u, "symbols");
    const ticker = (request.params as { ticker: string }).ticker.toUpperCase();
    const db = getDb();
    const [row] = await db.select().from(symbol).where(eq(symbol.ticker, ticker)).limit(1);
    if (!row) throw Object.assign(new Error("not found"), { statusCode: 404 });
    const pinned = (await userWatchlist(u.id)).has(ticker);
    const prices = await lastAndPrev(ticker);
    return {
      ...row,
      last: prices.last,
      change: prices.prev != null && prices.last != null ? ((prices.last - prices.prev) / prices.prev) * 100 : null,
      volume: prices.volume,
      watchlist: pinned,
    };
  });

  app.get("/api/symbols/:ticker/bars", async (request) => {
    const u = (request as AuthedRequest).finmonUser;
    await requireFlag(u, "symbols");
    const ticker = (request.params as { ticker: string }).ticker.toUpperCase();
    const q = request.query as Record<string, string | undefined>;
    const db = getDb();
    if (q.from && q.to) {
      const rows = await db
        .select()
        .from(dailyBar)
        .where(and(eq(dailyBar.ticker, ticker), sql`${dailyBar.date} >= ${q.from} AND ${dailyBar.date} <= ${q.to}`))
        .orderBy(asc(dailyBar.date));
      return rows.map(barOut);
    }
    const months = Number(q.months ?? 24);
    const rows = await db
      .select()
      .from(dailyBar)
      .where(eq(dailyBar.ticker, ticker))
      .orderBy(desc(dailyBar.date))
      .limit(months * 22);
    return [...rows].reverse().map(barOut);
  });

  app.get("/api/watchlist", async (request) => {
    const u = (request as AuthedRequest).finmonUser;
    const rows = await getDb()
      .select()
      .from(userWatchlistItem)
      .where(eq(userWatchlistItem.userId, u.id))
      .orderBy(asc(userWatchlistItem.position));
    return rows.map((r) => r.ticker);
  });

  app.post("/api/watchlist/:ticker", async (request) => {
    const u = (request as AuthedRequest).finmonUser;
    const ticker = (request.params as { ticker: string }).ticker.toUpperCase();
    const db = getDb();
    const existing = await db
      .select()
      .from(userWatchlistItem)
      .where(and(eq(userWatchlistItem.userId, u.id), eq(userWatchlistItem.ticker, ticker)))
      .limit(1);
    if (!existing.length) {
      const all = await db.select().from(userWatchlistItem).where(eq(userWatchlistItem.userId, u.id));
      await db.insert(userWatchlistItem).values({ userId: u.id, ticker, position: all.length });
    }
    const prices = await lastAndPrev(ticker);
    const [sym] = await db.select().from(symbol).where(eq(symbol.ticker, ticker)).limit(1);
    return {
      ticker,
      name: sym?.name ?? ticker,
      board: sym?.board ?? "",
      type: sym?.type ?? "stock",
      listed: sym?.listed ?? true,
      last: prices.last,
      change: prices.prev != null && prices.last != null ? ((prices.last - prices.prev) / prices.prev) * 100 : null,
      volume: prices.volume,
      watchlist: true,
    };
  });

  app.delete("/api/watchlist/:ticker", async (request) => {
    const u = (request as AuthedRequest).finmonUser;
    const ticker = (request.params as { ticker: string }).ticker.toUpperCase();
    await getDb()
      .delete(userWatchlistItem)
      .where(and(eq(userWatchlistItem.userId, u.id), eq(userWatchlistItem.ticker, ticker)));
    return { status: "ok" };
  });

  app.get("/api/alerts", async (request) => {
    const u = (request as AuthedRequest).finmonUser;
    await requireFlag(u, "alerts");
    return getDb().select().from(priceAlert).where(eq(priceAlert.userId, u.id)).orderBy(desc(priceAlert.id));
  });

  app.post("/api/alerts", async (request) => {
    const u = (request as AuthedRequest).finmonUser;
    await requireFlag(u, "alerts");
    const body = request.body as { ticker: string; op: string; price: number; mode?: string; enabled?: boolean };
    const db = getDb();
    await db.insert(priceAlert).values({
      userId: u.id,
      ticker: body.ticker.toUpperCase(),
      op: body.op,
      price: body.price,
      mode: body.mode ?? "once",
      enabled: body.enabled ?? true,
    });
    const [row] = await db.select().from(priceAlert).where(eq(priceAlert.userId, u.id)).orderBy(desc(priceAlert.id)).limit(1);
    return row;
  });

  app.delete("/api/alerts/:alertId", async (request) => {
    const u = (request as AuthedRequest).finmonUser;
    const id = Number((request.params as { alertId: string }).alertId);
    await getDb().delete(priceAlert).where(and(eq(priceAlert.id, id), eq(priceAlert.userId, u.id)));
    return { status: "ok" };
  });

  app.get("/api/symbols/:ticker/company/profile", async (request) => {
    const ticker = (request.params as { ticker: string }).ticker.toUpperCase();
    const [row] = await getDb().select().from(companyCache).where(eq(companyCache.ticker, ticker)).limit(1);
    const payload = (row?.payload ?? {}) as Record<string, unknown>;
    return { ticker: payload.ticker ?? ticker, profile: payload.profile ?? {}, fetched_at: payload.profile_at ?? payload.fetched_at };
  });

  app.get("/api/symbols/:ticker/company/statements", async (request) => {
    if (!takeToken("company", 30, 60_000)) throw Object.assign(new Error("rate limited"), { statusCode: 429 });
    const ticker = (request.params as { ticker: string }).ticker.toUpperCase();
    const db = getDb();
    const [row] = await db.select().from(companyCache).where(eq(companyCache.ticker, ticker)).limit(1);
    const payload = (row?.payload ?? {}) as Record<string, unknown>;
    const fresh = row?.fetchedAt && Date.now() - row.fetchedAt.getTime() < 24 * 3600 * 1000;
    if (fresh && payload.statements) {
      return {
        ticker,
        statements: payload.statements,
        ratios: payload.ratios ?? {},
        fetched_at: payload.statements_at ?? payload.fetched_at,
      };
    }
    const client = new VietcapClient();
    const [sym] = await db.select().from(symbol).where(eq(symbol.ticker, ticker)).limit(1);
    const loaded = await client.loadAll(ticker, sym?.board);
    const merged: Record<string, unknown> = {
      ...payload,
      ...loaded,
      statements_at: new Date().toISOString(),
    };
    const fetchedAt = new Date();
    if (row) {
      await db.update(companyCache).set({ payload: merged, fetchedAt }).where(eq(companyCache.ticker, ticker));
    } else {
      await db.insert(companyCache).values({ ticker, payload: merged, fetchedAt });
    }
    return { ticker, statements: loaded.statements, ratios: loaded.ratios, fetched_at: merged.statements_at };
  });

  app.get("/api/patterns", async (request) => {
    const u = (request as AuthedRequest).finmonUser;
    await requireFlag(u, "scans");
    return getDb().select().from(patternDef).where(eq(patternDef.userId, u.id)).orderBy(desc(patternDef.id));
  });

  app.get("/api/named-scans", async () => ({ runs: [], hits: [] }));

  app.get("/api/me/telegram", async (request) => {
    const u = (request as AuthedRequest).finmonUser;
    const [row] = await getDb().select().from(userTelegram).where(eq(userTelegram.userId, u.id)).limit(1);
    if (!row?.chatId) return { linked: false, deep_link: null };
    return { linked: true, chat_id: row.chatId };
  });

  app.post("/api/me/telegram/link", async (request) => {
    const u = (request as AuthedRequest).finmonUser;
    const token = randomUUID().replace(/-/g, "");
    const db = getDb();
    const existing = await db.select().from(userTelegram).where(eq(userTelegram.userId, u.id)).limit(1);
    if (existing.length) {
      await db.update(userTelegram).set({ linkToken: token }).where(eq(userTelegram.userId, u.id));
    } else {
      await db.insert(userTelegram).values({ userId: u.id, linkToken: token, chatId: null, linkedAt: null });
    }
    const bot = process.env.TELEGRAM_BOT_USERNAME ?? "finmon_bot";
    return { deep_link: `https://t.me/${bot}?start=${token}` };
  });

  app.get("/api/admin/users", async (request) => {
    await requireAdmin(auth, request);
    return getDb().select({ id: user.id, email: user.email, role: user.role, status: user.status, name: user.name }).from(user);
  });

  app.get("/api/admin/jobs", async (request) => {
    await requireAdmin(auth, request);
    return getDb().select().from(jobRun).orderBy(desc(jobRun.id)).limit(100);
  });

  app.post("/api/admin/jobs/retry", async (request) => {
    const adminUser = await requireAdmin(auth, request);
    const body = request.body as { job: string; run_id?: number };
    await getDb().insert(jobRequest).values({
      job: body.job,
      payload: body.run_id ? { run_id: body.run_id } : {},
      requestedBy: adminUser.id,
      createdAt: new Date(),
      status: "pending",
    });
    return { status: "queued" };
  });

  app.get("/api/admin/flags", async (request) => {
    await requireAdmin(auth, request);
    return getDb().select().from(featureFlag);
  });

  app.put("/api/admin/flags/:key", async (request) => {
    await requireAdmin(auth, request);
    const key = (request.params as { key: string }).key;
    const body = request.body as { enabled: boolean; allowed_roles: string[] };
    const existing = await getDb().select().from(featureFlag).where(eq(featureFlag.key, key)).limit(1);
    if (existing.length) {
      await getDb()
        .update(featureFlag)
        .set({ enabled: body.enabled, allowedRoles: body.allowed_roles })
        .where(eq(featureFlag.key, key));
    } else {
      await getDb()
        .insert(featureFlag)
        .values({ key, enabled: body.enabled, allowedRoles: body.allowed_roles, allowedPlans: [] });
    }
    return { status: "ok" };
  });

  app.get("/api/admin/config", async (request) => {
    await requireAdmin(auth, request);
    return getDb().select().from(appConfig);
  });
}

function barOut(r: typeof dailyBar.$inferSelect) {
  return { date: r.date, open: r.open, high: r.high, low: r.low, close: r.close, volume: r.volume, value: r.value };
}
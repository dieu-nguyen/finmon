import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { and, desc, eq } from "drizzle-orm";
import { marketSummary } from "../core/marketSummary.js";
import type { Env } from "../config/env.js";
import { getDb } from "../db/client.js";
import { appConfig, featureFlag, jobRequest, jobRun, priceAlert, user, userTelegram } from "../db/schema.js";
import type { Auth } from "./auth.js";
import { flagAllows, loadFeatureFlags } from "./flags.js";
import { httpError } from "./http.js";
import { takeToken } from "./rateLimit.js";
import { registerAnnotationRoutes } from "./routes/annotations.js";
import { registerCompanyRoutes } from "./routes/company.js";
import { registerPaperRoutes } from "./routes/paper.js";
import { registerPatternRoutes } from "./routes/patterns.js";
import { registerSymbolRoutes } from "./routes/symbols.js";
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

  app.get("/api/alerts", async (request) => {
    const u = (request as AuthedRequest).finmonUser;
    await requireFlag(u, "alerts");
    const rows = await getDb().select().from(priceAlert).where(eq(priceAlert.userId, u.id)).orderBy(desc(priceAlert.id));
    return rows.map(alertOut);
  });

  app.post("/api/alerts", async (request) => {
    const u = (request as AuthedRequest).finmonUser;
    await requireFlag(u, "alerts");
    const body = (request.body ?? {}) as { ticker?: string; op?: string; price?: number; mode?: string; enabled?: boolean };
    const ticker = String(body.ticker ?? "").trim().toUpperCase();
    const price = Number(body.price);
    const mode = body.mode ?? "once";
    if (!ticker) throw httpError(400, "ticker is required");
    if (body.op !== "gte" && body.op !== "lte") throw httpError(400, "invalid op");
    if (mode !== "once" && mode !== "repeat") throw httpError(400, "invalid mode");
    if (!Number.isInteger(price) || price <= 0) throw httpError(400, "invalid price");
    const db = getDb();
    const [res] = await db.insert(priceAlert).values({ userId: u.id, ticker, op: body.op, price, mode, enabled: body.enabled ?? true });
    const [row] = await db
      .select()
      .from(priceAlert)
      .where(and(eq(priceAlert.id, res.insertId), eq(priceAlert.userId, u.id)))
      .limit(1);
    return alertOut(row);
  });

  app.delete("/api/alerts/:alertId", async (request) => {
    const u = (request as AuthedRequest).finmonUser;
    const id = Number((request.params as { alertId: string }).alertId);
    await getDb().delete(priceAlert).where(and(eq(priceAlert.id, id), eq(priceAlert.userId, u.id)));
    return { status: "ok" };
  });

  registerSymbolRoutes(app, requireFlag);
  registerAnnotationRoutes(app);
  registerCompanyRoutes(app, requireFlag);
  registerPatternRoutes(app, requireFlag);
  registerPaperRoutes(app, requireFlag);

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

function alertOut(r: typeof priceAlert.$inferSelect) {
  return {
    id: r.id,
    ticker: r.ticker,
    op: r.op,
    price: r.price,
    mode: r.mode,
    enabled: r.enabled,
    last_fired_at: r.lastFiredAt ? new Date(r.lastFiredAt).toISOString() : null,
  };
}

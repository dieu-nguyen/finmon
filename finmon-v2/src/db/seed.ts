import { randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { loadEnv } from "../config/env.js";
import { defaultNavFlags } from "../server/flags.js";
import { getDb, getPool } from "./client.js";
import {
  appConfig,
  chartNote,
  drawing,
  featureFlag,
  patternDef,
  plan,
  priceAlert,
  user,
  userPageNote,
  userWatchlistItem,
  watchlistItem,
  pageNote,
} from "./schema.js";

async function main() {
  const env = loadEnv();
  const db = getDb();
  const adminEmail = env.ADMIN_EMAIL.toLowerCase();

  const flags = defaultNavFlags();
  for (const row of flags) {
    const existing = await db.select().from(featureFlag).where(eq(featureFlag.key, row.key)).limit(1);
    if (!existing.length) {
      await db.insert(featureFlag).values({
        key: row.key,
        enabled: row.enabled,
        allowedRoles: row.allowed_roles,
        allowedPlans: [],
      });
    }
  }

  const [freePlan] = await db.select().from(plan).where(eq(plan.slug, "free")).limit(1);
  if (!freePlan) {
    await db.insert(plan).values({ id: randomUUID(), slug: "free", name: "Free" });
  }

  const defaults: { key: string; value: unknown }[] = [
    { key: "banner", value: { text: "" } },
    { key: "scan_thresholds", value: { min_score: 0.55 } },
    { key: "rate_limits", value: { api_per_minute: 120, company_per_minute: 30 } },
  ];
  for (const row of defaults) {
    const existing = await db.select().from(appConfig).where(eq(appConfig.key, row.key)).limit(1);
    if (!existing.length) {
      await db.insert(appConfig).values({ key: row.key, value: row.value, updatedAt: new Date(), updatedBy: null });
    }
  }

  const [admin] = await db.select().from(user).where(eq(user.email, adminEmail)).limit(1);
  if (!admin) {
    console.log("No admin user yet; run signup with ADMIN_EMAIL then re-run seed to migrate v1 personal data.");
    await getPool().end();
    return;
  }

  const legacy = await db.select().from(watchlistItem);
  for (const [i, w] of legacy.entries()) {
    const exists = await db
      .select()
      .from(userWatchlistItem)
      .where(and(eq(userWatchlistItem.userId, admin.id), eq(userWatchlistItem.ticker, w.ticker)))
      .limit(1);
    if (exists.length) continue;
    await db.insert(userWatchlistItem).values({ userId: admin.id, ticker: w.ticker, position: i });
  }

  const notes = await db.select().from(pageNote);
  for (const n of notes) {
    await db
      .insert(userPageNote)
      .values({ userId: admin.id, ticker: n.ticker, body: n.body, updatedAt: n.updatedAt })
      .onDuplicateKeyUpdate({ set: { ticker: n.ticker } });
  }

  await db.update(priceAlert).set({ userId: admin.id }).where(isNull(priceAlert.userId));
  await db.update(drawing).set({ userId: admin.id }).where(isNull(drawing.userId));
  await db.update(chartNote).set({ userId: admin.id }).where(isNull(chartNote.userId));
  // Named-scan runs hang off the shared "Named patterns" row, which stays ownerless.
  await db
    .update(patternDef)
    .set({ userId: admin.id })
    .where(and(isNull(patternDef.userId), eq(patternDef.kind, "lookalike")));

  const adminRow = await db.select().from(user).where(eq(user.email, adminEmail)).limit(1);
  if (adminRow[0] && adminRow[0].role !== "admin") {
    await db.update(user).set({ role: "admin" }).where(eq(user.id, adminRow[0].id));
  }

  console.log("Seed complete for", adminEmail);
  await getPool().end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
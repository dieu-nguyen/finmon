import { eq } from "drizzle-orm";
import { getDb } from "../db/client.js";
import { featureFlag } from "../db/schema.js";

const NAV_FLAGS = [
  "market",
  "symbols",
  "compare",
  "scans",
  "patterns",
  "alerts",
  "gallery",
  "trade",
  "admin",
] as const;

export type NavFlag = (typeof NAV_FLAGS)[number];

export async function loadFeatureFlags(): Promise<Map<string, { enabled: boolean; roles: string[]; plans: string[] }>> {
  const rows = await getDb().select().from(featureFlag);
  const map = new Map<string, { enabled: boolean; roles: string[]; plans: string[] }>();
  for (const row of rows) {
    map.set(row.key, {
      enabled: row.enabled,
      roles: row.allowedRoles ?? ["user", "admin"],
      plans: row.allowedPlans ?? [],
    });
  }
  return map;
}

export function flagAllows(
  flags: Map<string, { enabled: boolean; roles: string[]; plans: string[] }>,
  key: string,
  role: string,
): boolean {
  const row = flags.get(key);
  if (!row) return key !== "trade" && key !== "admin";
  if (!row.enabled) return false;
  return row.roles.includes(role);
}

export function defaultNavFlags(): { key: NavFlag; enabled: boolean; allowed_roles: string[] }[] {
  return NAV_FLAGS.map((key) => ({
    key,
    enabled: key !== "trade",
    allowed_roles: key === "admin" ? ["admin"] : key === "trade" ? ["admin"] : ["user", "admin"],
  }));
}
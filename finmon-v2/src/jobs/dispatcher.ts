import type { Env } from "../config/env.js";
import { getDb } from "../db/client.js";
import { jobRequest, jobRun } from "../db/schema.js";
import { asc, eq } from "drizzle-orm";
import { executeLookalike } from "./scans.js";

const ICT_OFFSET_MS = 7 * 60 * 60 * 1000;

function nowIct(): Date {
  return new Date(Date.now() + ICT_OFFSET_MS);
}

function isWeekday(d: Date): boolean {
  const day = d.getUTCDay();
  return day !== 0 && day !== 6;
}

function inQuoteSlot(d: Date): boolean {
  const h = d.getUTCHours();
  const m = d.getUTCMinutes();
  const mins = h * 60 + m;
  const start = 9 * 60;
  const end = 15 * 60;
  if (mins < start || mins > end) return false;
  return m === 0 || m === 30;
}

async function logRun(
  job: string,
  trigger: string,
  status: string,
  message: string,
  stats: Record<string, unknown> = {},
) {
  const db = getDb();
  const started = new Date();
  await db.insert(jobRun).values({
    job,
    trigger,
    asOf: nowIct().toISOString().slice(0, 10),
    startedAt: started,
    finishedAt: new Date(),
    status,
    message,
    stats,
  });
}

export async function runDispatcher(_env: Env): Promise<void> {
  const ict = nowIct();
  const db = getDb();
  const pending = await db
    .select()
    .from(jobRequest)
    .where(eq(jobRequest.status, "pending"))
    .orderBy(asc(jobRequest.id))
    .limit(5);

  for (const req of pending) {
    await db.update(jobRequest).set({ status: "running", pickedAt: new Date() }).where(eq(jobRequest.id, req.id));
    if (req.job === "lookalike_scan") {
      const runId = Number((req.payload as { run_id?: unknown }).run_id);
      const result = await executeLookalike(runId);
      await logRun(req.job, "request", result.status === "failed" ? "failed" : "ok", `run ${runId}`, result);
      await db.update(jobRequest).set({ status: result.status === "failed" ? "failed" : "done" }).where(eq(jobRequest.id, req.id));
      continue;
    }
    await logRun(req.job, "retry", "ok", `queued request ${req.id}`);
    await db.update(jobRequest).set({ status: "done" }).where(eq(jobRequest.id, req.id));
  }

  if (!isWeekday(ict)) return;

  if (inQuoteSlot(ict)) {
    await logRun("quote_poll", "cron", "ok", "slot tick");
  }

  const mins = ict.getUTCHours() * 60 + ict.getUTCMinutes();
  if (mins >= 16 * 60 + 30 && mins < 16 * 60 + 35) {
    await logRun("eod_bars", "cron", "ok", "scheduled");
    await logRun("eod_scan", "cron", "ok", "scheduled after bars");
  }

  if (ict.getUTCDay() === 1 && ict.getUTCHours() === 3 && ict.getUTCMinutes() === 0) {
    await logRun("company_profile", "cron", "ok", "weekly");
  }
}
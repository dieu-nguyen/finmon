import { loadEnv } from "../config/env.js";
import { withLock } from "../db/client.js";
import { runDispatcher } from "../jobs/dispatcher.js";

const env = loadEnv();
const ran = await withLock("finmon_cron_dispatcher", async () => {
  await runDispatcher(env);
});
if (!ran) process.exit(0);
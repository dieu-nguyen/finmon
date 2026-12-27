import { loadEnv } from "../config/env.js";
import { getPool, withLock } from "../db/client.js";
import { runDispatcher } from "../jobs/dispatcher.js";

const env = loadEnv();
let code = 0;
try {
  await withLock("finmon_cron_dispatcher", async () => {
    await runDispatcher(env);
  });
} catch (err) {
  console.error(err);
  code = 1;
} finally {
  // Host cron starts a new process every minute; an open pool would keep each one alive.
  await getPool().end();
}
process.exit(code);

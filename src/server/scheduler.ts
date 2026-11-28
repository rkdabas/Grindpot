// In-process scheduler for `next dev` / `next start` on a long-running server.
// On serverless hosts, disable it (DISABLE_INTERNAL_SCHEDULER=1) and call /api/cron instead.

import { runAllJobs } from "./jobs";

declare global {
  var __grindpotScheduler: NodeJS.Timeout | undefined;
}

export function startScheduler(intervalMs = 60_000): void {
  if (globalThis.__grindpotScheduler) return;
  const tick = () => runAllJobs().catch((err) => console.error("[scheduler] job run failed", err));
  setTimeout(tick, 3_000).unref();
  globalThis.__grindpotScheduler = setInterval(tick, intervalMs);
  globalThis.__grindpotScheduler.unref();
  console.log(`[scheduler] running jobs every ${intervalMs / 1000}s`);
}

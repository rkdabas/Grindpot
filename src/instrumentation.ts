export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (process.env.DISABLE_INTERNAL_SCHEDULER === "1") return;
  // Serverless functions don't stay alive between requests; Vercel calls /api/cron instead (see vercel.json).
  if (process.env.VERCEL) return;
  const { startScheduler } = await import("./server/scheduler");
  startScheduler();
}

import { runAllJobs } from "@/server/jobs";

/**
 * For hosts without a long-running process (Vercel, Cloud Run, ...): hit this every few minutes.
 * Send `Authorization: Bearer $CRON_SECRET`. Without CRON_SECRET set it only works outside production.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const ok = secret ? req.headers.get("authorization") === `Bearer ${secret}` : process.env.NODE_ENV !== "production";
  if (!ok) return new Response("Unauthorized", { status: 401 });
  const started = Date.now();
  await runAllJobs();
  return Response.json({ ok: true, ms: Date.now() - started });
}

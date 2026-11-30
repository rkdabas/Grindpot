// Time-driven work: score finished weeks (which fills the pool), send daily reminders, delete old photos.
// Everything is idempotent (guarded by primary keys / dedupe keys), so it is safe to call
// from a page load, the in-process scheduler, and an external cron at the same time.
// (Settling the pool isn't time-driven: it happens when every member approves, see pool.ts.)

import { addDays, daysBetween, formatRange, hourIn, todayIn, type Day } from "@/domain/dates";
import { closedWeeks, weekEnd, weekNumber } from "@/domain/periods";
import { playedSince, playsOn } from "@/domain/roles";
import { passes, rankRows, scorePeriod } from "@/domain/scoring";
import { formatMoney } from "@/lib/format";
import { now, nowIso } from "./clock";
import { all, get, run, tx } from "./db";
import { appUrl, emailHtml, sendEmail } from "./email";
import { notify } from "./notify";
import {
  expiredProofs, getBet, getCheckInFor, getMembership, getPausedDay, getUser, listAllBets, listMembers, listMyBets, markProofRemoved,
} from "./repo";
import { deleteImage, PROOF_RETENTION_DAYS } from "./storage";
import { loadTimelines } from "./timeline";
import type { Bet } from "./types";

export async function runAllJobs(): Promise<void> {
  for (const bet of await listAllBets()) await runJobsForBet(bet.id);
}

// Page loads also run the jobs (so results appear even if the cron is late), but at most
// once a minute per bet on each server instance, so normal browsing doesn't pay for them.
const lastCatchUp = new Map<string, number>();
export async function catchUpJobsForBet(betId: string): Promise<void> {
  const t = Date.now();
  if (t - (lastCatchUp.get(betId) ?? 0) < 60_000) return;
  lastCatchUp.set(betId, t);
  await runJobsForBet(betId);
}

export async function runJobsForBet(betId: string): Promise<void> {
  const bet = await getBet(betId);
  if (!bet) return;
  const today = todayIn(bet.timezone, now());
  const closed = closedWeeks(bet, today);
  if (closed.length) {
    const done = new Set((await all<{ week_start: Day }>("SELECT week_start FROM week_finalizations WHERE bet_id = ?", bet.id)).map((w) => w.week_start));
    for (const ws of closed) if (!done.has(ws)) await finalizeWeek(bet, ws, today);
  }
  await sendReminders(bet);
  await purgeExpiredProofs(bet, today);
}

// ---------- photo retention ----------

/** Deletes proof photos (from Cloudinary or disk) once the check-in day is PROOF_RETENTION_DAYS (3) or more days old. The check-in itself stays. */
async function purgeExpiredProofs(bet: Bet, today: Day): Promise<void> {
  for (const p of await expiredProofs(bet.id, addDays(today, -PROOF_RETENTION_DAYS))) {
    try {
      await deleteImage(p.proof_path); // delete first: if this fails, the next run tries again
      await markProofRemoved(p.id, p.proof_path);
    } catch (err) {
      console.error(`[retention] could not delete ${p.proof_path}:`, err);
    }
  }
}

// ---------- weekly ----------

async function finalizeWeek(bet: Bet, weekStart: Day, today: Day): Promise<void> {
  if (await get("SELECT 1 FROM week_finalizations WHERE bet_id = ? AND week_start = ?", bet.id, weekStart)) return;

  const end = weekEnd(weekStart, bet);
  const everyone = await listMembers(bet.id);
  // An inspector who isn't taking part isn't scored (nor are members who joined after the week).
  const members = everyone.filter((m) => m.joined_on <= end && playedSince(m, weekStart));
  const timelines = await loadTimelines(bet, members, weekStart, end);
  const days = daysBetween(weekStart, end);

  const ranked = rankRows(
    members.map((m) => {
      const s = scorePeriod(days, today, timelines.get(m.user_id)!);
      const passed = passes(s.completed, s.eligible, bet.threshold_pct);
      return { userId: m.user_id, name: m.name, ...s, passed, penalty: passed ? 0 : bet.penalty_amount };
    }),
  );

  const added = ranked.reduce((sum, r) => sum + r.penalty, 0);
  const outcome = await tx(async () => {
    const res = await run(
      `INSERT OR IGNORE INTO week_finalizations (bet_id, week_start, week_end, threshold_pct, penalty_amount, finalized_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      bet.id, weekStart, end, bet.threshold_pct, bet.penalty_amount, nowIso(),
    );
    if (res.changes === 0) return null;
    for (const r of ranked) {
      await run(
        `INSERT INTO week_results (bet_id, week_start, user_id, eligible_days, completed_days, score_pct, passed, penalty, rank)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        bet.id, weekStart, r.userId, r.eligible, r.completed, r.pct, r.passed ? 1 : 0, r.penalty, r.rank,
      );
    }
    // Approvals to settle were for the old amount. Now that the pool grew, everyone approves again.
    const resetApprovals = added > 0 && (await run("DELETE FROM settle_approvals WHERE bet_id = ?", bet.id)).changes > 0;
    return { resetApprovals };
  });
  if (!outcome) return;

  const scored = ranked.filter((r) => r.rank !== null);
  const top = scored[0];
  const range = formatRange(weekStart, end);
  const poolNote =
    (added ? ` The pool grew by ${formatMoney(added, bet.currency)}.` : " Nothing was added to the pool.") +
    (outcome.resetApprovals ? " The settle request was reset because the amount changed, so everyone needs to approve again." : "");
  for (const r of ranked) {
    let body: string;
    if (r.pct === null) body = "No active days for you this week, so no score this time.";
    else if (r.passed) body = `#${r.rank} of ${scored.length} with ${r.pct}%. You're safe this week.`;
    else body = `#${r.rank} of ${scored.length} with ${r.pct}%, below ${bet.threshold_pct}%. ${formatMoney(r.penalty, bet.currency)} goes into the pool.`;
    if (top && top.userId !== r.userId) body += ` Top: ${top.name} (${top.pct}%).`;
    body += poolNote;
    await notify({
      userIds: [r.userId],
      betId: bet.id,
      type: "week_results",
      title: `${bet.name}: week ${weekNumber(bet, weekStart)} (${range})`,
      body,
      link: `/bets/${bet.id}/weeks`,
      dedupeKey: `week:${bet.id}:${weekStart}`,
    });
  }
  // The inspector, if they sat this week out, gets a summary instead.
  const inspector = everyone.find((m) => m.user_id === bet.inspector_id && !ranked.some((r) => r.userId === m.user_id));
  if (inspector) {
    const failed = ranked.filter((r) => r.penalty > 0).map((r) => `${r.name.split(" ")[0]} (${r.pct}%)`);
    await notify({
      userIds: [inspector.user_id],
      betId: bet.id,
      type: "week_results",
      title: `${bet.name}: week ${weekNumber(bet, weekStart)} (${range}) scored`,
      body: (top ? `Top: ${top.name} (${top.pct}%). ` : "") + (failed.length ? `Below ${bet.threshold_pct}%: ${failed.join(", ")}.` : "Everyone passed.") + poolNote,
      link: `/bets/${bet.id}/weeks`,
      dedupeKey: `week:${bet.id}:${weekStart}`,
    });
  }
}

// ---------- daily reminder ----------

async function sendReminders(bet: Bet): Promise<void> {
  const at = now();
  const today = todayIn(bet.timezone, at);
  if (hourIn(bet.timezone, at) < bet.reminder_hour) return;
  if (today < bet.start_date || (bet.end_date && today > bet.end_date)) return;
  const key = `reminder:${bet.id}:${today}`;
  const [paused, members, checkedIn, reminded] = await Promise.all([
    getPausedDay(bet.id, today),
    listMembers(bet.id),
    all<{ user_id: string }>("SELECT user_id FROM check_ins WHERE bet_id = ? AND day = ?", bet.id, today),
    all<{ user_id: string }>("SELECT user_id FROM notifications WHERE bet_id = ? AND dedupe_key = ?", bet.id, key),
  ]);
  if (paused) return;
  // Skip people who checked in, and people already reminded today (their email went out with it).
  const skip = new Set([...checkedIn, ...reminded].map((r) => r.user_id));
  const pending = members.filter((m) => playsOn(m, today) && !skip.has(m.user_id));
  for (const m of pending) {
    await notify({
      userIds: [m.user_id],
      betId: bet.id,
      type: "reminder",
      title: `Reminder: ${bet.name}`,
      body: "You haven't checked in today. Post your proof before midnight.",
      link: `/bets/${bet.id}`,
      dedupeKey: key,
    });
    await emailReminder(m.user_id, today);
  }
}

/**
 * One email a day, listing every bet the person still has to check in for today.
 * Sent when the first of their bets reaches its reminder hour.
 */
async function emailReminder(userId: string, today: Day): Promise<void> {
  const user = await getUser(userId);
  if (!user?.email_reminders) return;
  const due: Bet[] = [];
  for (const b of await listMyBets(userId)) {
    const d = todayIn(b.timezone, now());
    const membership = await getMembership(b.id, userId);
    if (d < b.start_date || (b.end_date && d > b.end_date) || !membership || !playsOn(membership, d)) continue;
    if (!(await getPausedDay(b.id, d)) && !(await getCheckInFor(b.id, userId, d))) due.push(b);
  }
  if (due.length === 0) return;

  const base = appUrl();
  const first = user.name.split(" ")[0];
  const subject = due.length === 1 ? `⏰ Check in today: ${due[0].name}` : `⏰ ${due.length} check-ins due today`;
  const lines = due.map((b) => `• ${b.name}: ${base}/bets/${b.id}`);
  await sendEmail({
    userId,
    to: user.email,
    subject,
    dedupeKey: `daily-reminder:${today}`,
    text: `Hi ${first},\n\nYou haven't posted today's proof yet:\n${lines.join("\n")}\n\nPost it before midnight so the day counts.\n\nDon't want these emails? Turn them off in your profile: ${base}/profile`,
    html: emailHtml({
      heading: `Hi ${first}, don't break the streak 🔥`,
      paragraphs: [
        due.length === 1 ? `You haven't posted today's proof for ${due[0].name} yet.` : `You haven't posted today's proof for ${due.length} bets yet.`,
        "Post it before midnight so the day counts.",
      ],
      buttons: due.map((b) => ({ label: `Check in: ${b.name}`, href: `${base}/bets/${b.id}` })),
      footer: `You get one reminder a day from Grindpot. Turn them off in your profile: ${base}/profile`,
    }),
  });
}

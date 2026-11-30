// Scoring rules. Pure functions: no database, no clock.
//
//  - Every active day you either post a check-in (done) or you don't (missed).
//  - Paused days are skipped for everyone: they count neither for nor against anyone. Only the bet's owner pauses days.
//  - A check-in shows "awaiting approval" until its reviewers approve it ("completed"): the inspector, if the bet
//    has one, otherwise every other member (see roles.ts). It still counts unless it's rejected, so a reviewer
//    who never reviews can't make you pay.
//  - A rejected check-in counts as a miss.
//  - Weekly score = done days / eligible days. You pass the week if score >= the bet's threshold.

import { addDays, type Day } from "./dates";

export type DayStatus =
  | "done" // posted, and every other member approved it (or the week was scored without a rejection)
  | "pending" // posted, still awaiting approval; counts unless it gets rejected
  | "rejected" // posted, but the group rejected the proof
  | "missed" // day is over and nothing was posted
  | "paused" // the bet was paused that day (for everyone)
  | "today" // today, not posted yet
  | "upcoming" // in the future
  | "inactive"; // before the member joined / bet started, or after it ended

export interface MemberTimeline {
  activeFrom: Day;
  activeTo: Day | null;
  checkIns: Map<Day, { rejected: boolean; pending?: boolean }>;
  pausedDays: Set<Day>;
}

export function dayStatus(day: Day, today: Day, t: MemberTimeline): DayStatus {
  if (day < t.activeFrom || (t.activeTo !== null && day > t.activeTo)) return "inactive";
  if (t.pausedDays.has(day)) return "paused";
  const ci = t.checkIns.get(day);
  if (ci) return ci.rejected ? "rejected" : ci.pending ? "pending" : "done";
  if (day === today) return "today";
  if (day > today) return "upcoming";
  return "missed";
}

export interface PeriodScore {
  days: { day: Day; status: DayStatus }[];
  eligible: number;
  completed: number;
  /** Rounded percentage, or null when there were no eligible days (fully paused / not active). */
  pct: number | null;
  /** Days still to come in the period that could still count (today-not-posted + upcoming). */
  remaining: number;
}

export function scorePeriod(days: Day[], today: Day, t: MemberTimeline): PeriodScore {
  let eligible = 0;
  let completed = 0;
  let remaining = 0;
  const out = days.map((day) => {
    const status = dayStatus(day, today, t);
    if (status === "done" || status === "pending") {
      eligible++;
      completed++;
    } else if (status === "missed" || status === "rejected") {
      eligible++;
    } else if (status === "today" || status === "upcoming") {
      remaining++;
    }
    return { day, status };
  });
  return { days: out, eligible, completed, remaining, pct: eligible ? Math.round((completed * 100) / eligible) : null };
}

/** Exact comparison (no rounding): 69.9% does not pass a 70% bar. No eligible days = exempt = pass. */
export function passes(completed: number, eligible: number, thresholdPct: number): boolean {
  return eligible === 0 || completed * 100 >= thresholdPct * eligible;
}

/**
 * How many of the remaining days must still be done to finish the period at or above the threshold,
 * assuming every remaining day ends up eligible. Returns null if it is no longer reachable.
 */
export function daysNeeded(s: Pick<PeriodScore, "completed" | "eligible" | "remaining">, thresholdPct: number): number | null {
  const total = s.eligible + s.remaining;
  if (total === 0) return 0;
  const need = Math.max(0, Math.ceil((thresholdPct * total) / 100) - s.completed);
  return need > s.remaining ? null : need;
}

/** Competition ranking (1, 2, 2, 4) by score then done days. Exempt rows (pct null) get no rank. */
export function rankRows<T extends { pct: number | null; completed: number; name: string }>(
  rows: T[],
): (T & { rank: number | null })[] {
  const sorted = [...rows].sort((a, b) => {
    if (a.pct === null || b.pct === null) return a.pct === b.pct ? a.name.localeCompare(b.name) : a.pct === null ? 1 : -1;
    return b.pct - a.pct || b.completed - a.completed || a.name.localeCompare(b.name);
  });
  let rank = 0;
  return sorted.map((row, i) => {
    if (row.pct === null) return { ...row, rank: null };
    const prev = sorted[i - 1];
    if (!prev || prev.pct !== row.pct || prev.completed !== row.completed) rank = i + 1;
    return { ...row, rank };
  });
}

/** Consecutive done days ending today (or yesterday, if today isn't posted yet). Paused days don't break it. */
export function currentStreak(today: Day, t: MemberTimeline): number {
  let streak = 0;
  for (let d = today, i = 0; i < 1000; d = addDays(d, -1), i++) {
    const s = dayStatus(d, today, t);
    if (s === "done" || s === "pending") streak++;
    else if (s === "today" || s === "paused") continue;
    else break;
  }
  return streak;
}

/**
 * Peer review: a check-in is rejected when at least half of the *other* members dispute it
 * and disputes outnumber approvals.
 */
export function isRejected(rejects: number, approves: number, otherMembers: number): boolean {
  if (rejects === 0 || otherMembers === 0) return false;
  return rejects * 2 >= otherMembers && rejects > approves;
}

export type ReviewStatus =
  | "completed" // every other member approved
  | "awaiting" // approvals still missing; counts unless rejected
  | "auto" // the week was scored while approvals were still missing and nobody rejected it: it counted
  | "rejected"; // the group rejected it: counts as a miss

/** `reviewers` = the other members who had joined by the check-in day. `scored` = its week is finalized (voting closed). */
export function reviewStatus(approves: number, rejects: number, reviewers: number, scored: boolean): ReviewStatus {
  if (isRejected(rejects, approves, reviewers)) return "rejected";
  if (approves >= reviewers) return "completed";
  return scored ? "auto" : "awaiting";
}

/** Competition places by current streak (1, 1, 3): people on the same streak share a place. */
export function placeByStreak<T extends { streak: number; name: string }>(rows: T[]): (T & { place: number })[] {
  const sorted = [...rows].sort((a, b) => b.streak - a.streak || a.name.localeCompare(b.name));
  let place = 0;
  return sorted.map((row, i) => {
    if (i === 0 || sorted[i - 1].streak !== row.streak) place = i + 1;
    return { ...row, place };
  });
}

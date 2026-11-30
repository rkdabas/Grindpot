// Builds each member's day-by-day timeline from the database and scores it with the pure domain rules.

import { addDays, daysBetween, maxDay, minDay, type Day } from "@/domain/dates";
import { currentStreak, daysNeeded, rankRows, scorePeriod, type MemberTimeline, type PeriodScore } from "@/domain/scoring";
import { listCheckIns, listPauses } from "./repo";
import type { Bet, Member } from "./types";

export async function loadTimelines(bet: Bet, members: Member[], from: Day, to: Day): Promise<Map<string, MemberTimeline>> {
  const [pauses, checkIns] = await Promise.all([listPauses(bet.id, from, to), listCheckIns(bet, from, to)]);
  const pausedDays = new Set(pauses.map((p) => p.day));
  const map = new Map<string, MemberTimeline>();
  for (const m of members) {
    map.set(m.user_id, {
      activeFrom: maxDay(bet.start_date, m.joined_on),
      // An inspector who sits out stops counting from the day they became inspector.
      activeTo: m.active_until === null ? bet.end_date : bet.end_date === null ? m.active_until : minDay(bet.end_date, m.active_until),
      checkIns: new Map(),
      pausedDays,
    });
  }
  for (const c of checkIns) map.get(c.user_id)?.checkIns.set(c.day, { rejected: c.rejected, pending: c.review === "awaiting" });
  return map;
}

export interface BoardRow extends PeriodScore {
  member: Member;
  name: string;
  rank: number | null;
  streak: number;
  needed: number | null;
  atRisk: boolean;
}

/** Live leaderboard for the bet week starting `weekStart`, as of `today`. */
export async function weekBoard(bet: Bet, members: Member[], weekStart: Day, today: Day): Promise<BoardRow[]> {
  const weekDays = daysBetween(weekStart, addDays(weekStart, 6));
  // Load further back than the week so streaks are accurate.
  const timelines = await loadTimelines(bet, members, addDays(today, -180), weekDays[6]);
  const rows = members.map((member) => {
    const t = timelines.get(member.user_id)!;
    const score = scorePeriod(weekDays, today, t);
    const needed = daysNeeded(score, bet.threshold_pct);
    const atRisk = needed === null || (score.remaining > 0 && needed >= score.remaining && needed > 0);
    return { ...score, member, name: member.name, streak: currentStreak(today, t), needed, atRisk };
  });
  return rankRows(rows);
}

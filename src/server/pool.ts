// The pool: it starts at 0 each month and grows automatically each time a week is scored
// (the penalties of everyone below the pass mark go in). It is paid out when the month settles.

import { FAR_FUTURE, maxDay, minDay, type Day, type Month } from "@/domain/dates";
import { weekEnd, weekMonth, weekNumber, weekStartOf, weeksOfMonth } from "@/domain/periods";
import { all } from "./db";
import { listFinalizedWeeks } from "./repo";
import type { Bet, Member } from "./types";

/** The month whose pool is currently filling up (the month the current week will be settled in). */
export function openMonth(bet: Bet, today: Day): Month {
  const d = minDay(maxDay(today, bet.start_date), bet.end_date ?? FAR_FUTURE);
  return weekMonth(weekStartOf(bet, d));
}

type ResultRow = { week_start: Day; user_id: string; name: string; penalty: number; score_pct: number | null; passed: number };

/** Every member's result for the scored weeks that belong to `month`. */
export async function monthPenalties(bet: Bet, month: Month): Promise<ResultRow[]> {
  const weeks = weeksOfMonth(bet, month);
  if (!weeks.length) return [];
  return all<ResultRow>(
    `SELECT r.week_start, r.user_id, u.name, r.penalty, r.score_pct, r.passed
       FROM week_results r JOIN users u ON u.id = r.user_id
      WHERE r.bet_id = ? AND r.week_start IN (${weeks.map(() => "?").join(",")})
      ORDER BY r.week_start DESC, u.name`,
    bet.id,
    ...weeks,
  );
}

export interface LedgerWeek {
  weekStart: Day;
  weekEnd: Day;
  number: number;
  scored: boolean;
  /** What this week added to the pool. */
  added: number;
  payers: ResultRow[];
  /** Pool total after this week (the previous total while the week is still running). */
  total: number;
}

/** The month's pool week by week, starting from 0. Weeks not scored yet are included with `scored: false`. */
export async function poolLedger(bet: Bet, month: Month): Promise<LedgerWeek[]> {
  const scored = new Set((await listFinalizedWeeks(bet.id)).map((w) => w.week_start));
  const rows = await monthPenalties(bet, month);
  let total = 0;
  return weeksOfMonth(bet, month).map((ws) => {
    const payers = rows.filter((r) => r.week_start === ws && r.penalty > 0);
    const added = payers.reduce((s, r) => s + r.penalty, 0);
    total += added;
    return { weekStart: ws, weekEnd: weekEnd(ws, bet), number: weekNumber(bet, ws), scored: scored.has(ws), added, payers, total };
  });
}

export interface Contribution {
  member: Member;
  /** Paid into the pool this month (the open month). */
  thisMonth: number;
  /** Paid into the pool since the bet started. */
  allTime: number;
  failedWeeks: number;
  scoredWeeks: number;
}

/** How much each member has put into the pool, this month and since the bet started. Biggest contributor first. */
export async function contributions(bet: Bet, members: Member[], month: Month): Promise<Contribution[]> {
  const totals = await all<{ user_id: string; all_time: number; failed: number; scored: number }>(
    `SELECT user_id, SUM(penalty) AS all_time, SUM(passed = 0) AS failed, SUM(score_pct IS NOT NULL) AS scored
       FROM week_results WHERE bet_id = ? GROUP BY user_id`,
    bet.id,
  );
  const monthRows = await monthPenalties(bet, month);
  return members
    .map((member) => {
      const t = totals.find((x) => x.user_id === member.user_id);
      return {
        member,
        thisMonth: monthRows.filter((r) => r.user_id === member.user_id).reduce((s, r) => s + r.penalty, 0),
        allTime: t?.all_time ?? 0,
        failedWeeks: t?.failed ?? 0,
        scoredWeeks: t?.scored ?? 0,
      };
    })
    .sort((a, b) => b.allTime - a.allTime || b.thisMonth - a.thisMonth || a.member.name.localeCompare(b.member.name));
}

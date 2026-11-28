// The pool: it starts at 0 and grows automatically each time a week is scored (everyone below the
// pass mark adds the bet's penalty under their name). It keeps growing, week after week, until the
// group settles it: every member taps Settle, and when the last one does the pool goes back to 0
// and the amounts are saved as a settlement (see pool_settlements).

import type { Day } from "@/domain/dates";
import { weekEnd, weekNumber } from "@/domain/periods";
import { nowIso } from "./clock";
import { all, get, run, tx } from "./db";
import { newId } from "./ids";
import type { Bet, Member } from "./types";

export interface MemberShare {
  member: Member;
  /** What they have put into the current pool. */
  amount: number;
  /** Weeks they failed since the last settlement. */
  failedWeeks: number;
}

export interface PoolNow {
  total: number;
  /** Every current member, biggest contributor first. */
  shares: MemberShare[];
}

/** The current pool and each member's part of it (everything not settled yet). */
export async function currentPool(bet: Bet, members: Member[]): Promise<PoolNow> {
  const rows = await all<{ user_id: string; amount: number; failed: number }>(
    `SELECT user_id, SUM(penalty) AS amount, SUM(passed = 0 AND score_pct IS NOT NULL) AS failed
       FROM week_results WHERE bet_id = ? AND settlement_id IS NULL GROUP BY user_id`,
    bet.id,
  );
  const byUser = new Map(rows.map((r) => [r.user_id, r]));
  const shares = members
    .map((member) => ({ member, amount: byUser.get(member.user_id)?.amount ?? 0, failedWeeks: byUser.get(member.user_id)?.failed ?? 0 }))
    .sort((a, b) => b.amount - a.amount || a.member.name.localeCompare(b.member.name));
  return { total: shares.reduce((s, x) => s + x.amount, 0), shares };
}

/** Just the total, for cards that only show the number. */
export async function poolTotal(betId: string): Promise<number> {
  return (await get<{ total: number | null }>("SELECT SUM(penalty) AS total FROM week_results WHERE bet_id = ? AND settlement_id IS NULL", betId))?.total ?? 0;
}

export interface Payer {
  user_id: string;
  name: string;
  penalty: number;
  score_pct: number | null;
}

export interface PoolWeek {
  weekStart: Day;
  weekEnd: Day;
  number: number;
  /** What this week added to the pool. */
  added: number;
  payers: Payer[];
  /** Pool total after this week. */
  total: number;
}

/** The scored weeks in the current pool (since the last settlement), oldest first, with a running total. */
export async function poolWeeks(bet: Bet): Promise<PoolWeek[]> {
  const rows = await all<Payer & { week_start: Day }>(
    `SELECT r.week_start, r.user_id, u.name, r.penalty, r.score_pct
       FROM week_results r JOIN users u ON u.id = r.user_id
      WHERE r.bet_id = ? AND r.settlement_id IS NULL
      ORDER BY r.week_start, r.penalty DESC, u.name`,
    bet.id,
  );
  const weeks = new Map<Day, PoolWeek>();
  let total = 0;
  for (const r of rows) {
    let w = weeks.get(r.week_start);
    if (!w) {
      w = { weekStart: r.week_start, weekEnd: weekEnd(r.week_start, bet), number: weekNumber(bet, r.week_start), added: 0, payers: [], total };
      weeks.set(r.week_start, w);
    }
    if (r.penalty > 0) {
      w.payers.push(r);
      w.added += r.penalty;
      total += r.penalty;
    }
    w.total = total;
  }
  return [...weeks.values()];
}

// ---------- settling ----------

export const listSettleApprovals = (betId: string) =>
  all<{ user_id: string; name: string; created_at: string }>(
    `SELECT a.user_id, u.name, a.created_at FROM settle_approvals a JOIN users u ON u.id = a.user_id
      WHERE a.bet_id = ? ORDER BY a.created_at`,
    betId,
  );

/** For each of the given bets with a settle request open: how many approved, and whether `userId` did. */
export async function settleRequests(betIds: string[], userId: string) {
  if (!betIds.length) return new Map<string, { approved: number; mine: boolean }>();
  const rows = await all<{ bet_id: string; approved: number; mine: number }>(
    `SELECT bet_id, COUNT(*) AS approved, MAX(user_id = ?) AS mine FROM settle_approvals
      WHERE bet_id IN (${betIds.map(() => "?").join(",")}) GROUP BY bet_id`,
    userId,
    ...betIds,
  );
  return new Map(rows.map((r) => [r.bet_id, { approved: r.approved, mine: !!r.mine }]));
}

export type ApproveResult =
  | { status: "empty" }
  | { status: "waiting"; first: boolean; total: number; approved: number; members: number }
  | { status: "settled"; settlementId: string; total: number };

/**
 * Records `userId`'s approval to settle the current pool. If every member has now approved, settles it:
 * the pool's penalties are stamped with a new settlement (so the pool reads 0 again) and the approvals are cleared.
 * Runs in one write transaction, so two members approving at the same moment can't both miss the last approval.
 */
export function approveSettle(betId: string, userId: string): Promise<ApproveResult> {
  return tx(async () => {
    const open = await get<{ total: number | null; first_week: Day | null; last_week: Day | null }>(
      "SELECT SUM(penalty) AS total, MIN(week_start) AS first_week, MAX(week_start) AS last_week FROM week_results WHERE bet_id = ? AND settlement_id IS NULL",
      betId,
    );
    const total = open?.total ?? 0;
    if (total <= 0) return { status: "empty" };

    const before = await get<{ n: number }>("SELECT COUNT(*) AS n FROM settle_approvals WHERE bet_id = ?", betId);
    await run("INSERT OR IGNORE INTO settle_approvals (bet_id, user_id, created_at) VALUES (?, ?, ?)", betId, userId, nowIso());
    const counts = (await get<{ members: number; approved: number }>(
      `SELECT COUNT(*) AS members, SUM(EXISTS (SELECT 1 FROM settle_approvals a WHERE a.bet_id = m.bet_id AND a.user_id = m.user_id)) AS approved
         FROM memberships m WHERE m.bet_id = ?`,
      betId,
    ))!;
    if (counts.approved < counts.members) {
      return { status: "waiting", first: before?.n === 0, total, approved: counts.approved, members: counts.members };
    }

    const id = newId();
    await run(
      "INSERT INTO pool_settlements (id, bet_id, total, first_week, last_week, settled_at) VALUES (?, ?, ?, ?, ?, ?)",
      id, betId, total, open!.first_week, open!.last_week, nowIso(),
    );
    await run("UPDATE week_results SET settlement_id = ? WHERE bet_id = ? AND settlement_id IS NULL", id, betId);
    await run("DELETE FROM settle_approvals WHERE bet_id = ?", betId);
    return { status: "settled", settlementId: id, total };
  });
}

/** Takes back `userId`'s approval. Returns false if they hadn't approved. */
export async function withdrawSettle(betId: string, userId: string): Promise<boolean> {
  return (await run("DELETE FROM settle_approvals WHERE bet_id = ? AND user_id = ?", betId, userId)).changes > 0;
}

export interface Settlement {
  id: string;
  total: number;
  first_week: Day;
  last_week: Day;
  settled_at: string;
  shares: { user_id: string; name: string; amount: number }[];
}

/** Past settlements, newest first, each with what every member had put in. */
export async function listPoolSettlements(betId: string): Promise<Settlement[]> {
  const [settlements, shares] = await Promise.all([
    all<Omit<Settlement, "shares">>(
      "SELECT id, total, first_week, last_week, settled_at FROM pool_settlements WHERE bet_id = ? ORDER BY settled_at DESC",
      betId,
    ),
    all<{ settlement_id: string; user_id: string; name: string; amount: number }>(
      `SELECT r.settlement_id, r.user_id, u.name, SUM(r.penalty) AS amount
         FROM week_results r JOIN users u ON u.id = r.user_id
        WHERE r.bet_id = ? AND r.settlement_id IS NOT NULL
        GROUP BY r.settlement_id, r.user_id
        ORDER BY amount DESC, u.name`,
      betId,
    ),
  ]);
  return settlements.map((s) => ({ ...s, shares: shares.filter((x) => x.settlement_id === s.id) }));
}

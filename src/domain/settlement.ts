// Monthly settlement. Pure functions.
//
//  - Each week a member finishes below the threshold, the bet's penalty goes into the pool.
//  - At month end the pool is split equally between members with a clean sheet
//    (no failed week that month, and at least one scored week).
//  - If nobody has a clean sheet, the member(s) with the best monthly score share it.
//  - Net balances are then reduced to a short list of "A pays B" transfers.

export interface MemberMonth {
  userId: string;
  name: string;
  penalties: number;
  failedWeeks: number;
  eligibleDays: number;
  completedDays: number;
}

export interface Transfer {
  from: string;
  to: string;
  amount: number;
}

export type PayoutRule = "none" | "clean_sheet" | "top_score";

export interface MonthSettlement {
  pool: number;
  rule: PayoutRule;
  members: { userId: string; penalties: number; payout: number; net: number; pct: number | null }[];
  transfers: Transfer[];
}

const pctOf = (m: MemberMonth) => (m.eligibleDays ? (m.completedDays * 100) / m.eligibleDays : null);

export function settleMonth(members: MemberMonth[]): MonthSettlement {
  const pool = members.reduce((s, m) => s + m.penalties, 0);
  const byScore = [...members].sort(
    (a, b) => (pctOf(b) ?? -1) - (pctOf(a) ?? -1) || a.name.localeCompare(b.name),
  );

  let rule: PayoutRule = "none";
  let recipients: MemberMonth[] = [];
  if (pool > 0) {
    recipients = byScore.filter((m) => m.failedWeeks === 0 && m.eligibleDays > 0);
    rule = "clean_sheet";
    if (recipients.length === 0) {
      const best = pctOf(byScore[0]);
      recipients = byScore.filter((m) => m.eligibleDays > 0 && pctOf(m) === best);
      rule = "top_score";
    }
  }

  // Equal split in whole units; leftover units go to the best scorers first.
  const payout = new Map<string, number>();
  if (recipients.length) {
    const base = Math.floor(pool / recipients.length);
    let leftover = pool - base * recipients.length;
    for (const r of recipients) {
      payout.set(r.userId, base + (leftover > 0 ? 1 : 0));
      leftover--;
    }
  }

  const rows = members.map((m) => {
    const p = payout.get(m.userId) ?? 0;
    const pct = pctOf(m);
    return { userId: m.userId, penalties: m.penalties, payout: p, net: p - m.penalties, pct: pct === null ? null : Math.round(pct) };
  });

  return { pool, rule, members: rows, transfers: simplifyDebts(rows.map((r) => [r.userId, r.net])) };
}

/** Greedy matching of the biggest debtor with the biggest creditor. At most n-1 transfers. */
export function simplifyDebts(nets: [string, number][]): Transfer[] {
  const debtors = nets.filter(([, n]) => n < 0).map(([id, n]) => ({ id, left: -n }));
  const creditors = nets.filter(([, n]) => n > 0).map(([id, n]) => ({ id, left: n }));
  debtors.sort((a, b) => b.left - a.left || a.id.localeCompare(b.id));
  creditors.sort((a, b) => b.left - a.left || a.id.localeCompare(b.id));

  const transfers: Transfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const amount = Math.min(debtors[i].left, creditors[j].left);
    if (amount > 0) transfers.push({ from: debtors[i].id, to: creditors[j].id, amount });
    debtors[i].left -= amount;
    creditors[j].left -= amount;
    if (debtors[i].left === 0) i++;
    if (creditors[j].left === 0) j++;
  }
  return transfers;
}

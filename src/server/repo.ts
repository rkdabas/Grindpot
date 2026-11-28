// Data access. Plain SQL over libSQL (a local SQLite file, or Turso in production). Every query is async.

import { addDays, todayIn, type Day } from "@/domain/dates";
import { weekStartOf } from "@/domain/periods";
import { reviewStatus } from "@/domain/scoring";
import { now, nowIso } from "./clock";
import { all, get, run, tx } from "./db";
import { newId, newInviteCode } from "./ids";
import type { Bet, CheckIn, CheckInView, Member, Pause, Rule, Transfer, User, WeekResult } from "./types";

// ---------- users ----------

const USER_COLS = "id, name, email, avatar_path, avatar_url, google_sub, email_reminders, created_at";

export const getUser = (id: string) => get<User>(`SELECT ${USER_COLS} FROM users WHERE id = ?`, id);

export const getUserWithHash = (email: string) =>
  get<User & { password_hash: string }>(`SELECT ${USER_COLS}, password_hash FROM users WHERE email = ?`, email);

export async function createUser(name: string, email: string, passwordHash: string, google?: { sub: string; picture: string | null }): Promise<string> {
  const id = newId();
  await run(
    "INSERT INTO users (id, name, email, password_hash, google_sub, avatar_url, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    id, name, email, passwordHash, google?.sub ?? null, google?.picture ?? null, nowIso(),
  );
  return id;
}

export async function updateUser(id: string, name: string, emailReminders = true) {
  await run("UPDATE users SET name = ?, email_reminders = ? WHERE id = ?", name, emailReminders ? 1 : 0, id);
}

export const getUserByGoogleSub = (sub: string) => get<User>(`SELECT ${USER_COLS} FROM users WHERE google_sub = ?`, sub);

export async function linkGoogle(userId: string, sub: string, picture: string | null) {
  await run("UPDATE users SET google_sub = ?, avatar_url = COALESCE(avatar_url, ?) WHERE id = ?", sub, picture, userId);
}

export const setAvatarPath = (userId: string, stored: string | null) => run("UPDATE users SET avatar_path = ? WHERE id = ?", stored, userId);

// ---------- bets & members ----------

export const getBet = (id: string) => get<Bet>("SELECT * FROM bets WHERE id = ?", id);
export const getBetByCode = (code: string) => get<Bet>("SELECT * FROM bets WHERE invite_code = ?", code.toUpperCase());
export const listAllBets = () => all<Bet>("SELECT * FROM bets");

export const betToday = (bet: Pick<Bet, "timezone">): Day => todayIn(bet.timezone, now());

export const listMyBets = (userId: string) =>
  all<Bet & { role: string; member_count: number }>(
    `SELECT b.*, m.role, (SELECT COUNT(*) FROM memberships x WHERE x.bet_id = b.id) AS member_count
       FROM bets b JOIN memberships m ON m.bet_id = b.id
      WHERE m.user_id = ?
      ORDER BY b.created_at DESC`,
    userId,
  );

export const listMembers = (betId: string) =>
  all<Member>(
    `SELECT m.user_id, u.name, u.email, u.email_reminders, u.avatar_path, u.avatar_url, m.role, m.goal, m.joined_on
       FROM memberships m JOIN users u ON u.id = m.user_id
      WHERE m.bet_id = ?
      ORDER BY m.role = 'admin' DESC, u.name`,
    betId,
  );

export const getMembership = (betId: string, userId: string) =>
  get<Member>(
    `SELECT m.user_id, u.name, u.email, u.email_reminders, u.avatar_path, u.avatar_url, m.role, m.goal, m.joined_on
       FROM memberships m JOIN users u ON u.id = m.user_id
      WHERE m.bet_id = ? AND m.user_id = ?`,
    betId,
    userId,
  );

export type BetInput = Pick<
  Bet,
  "name" | "goal" | "start_date" | "end_date" | "timezone" | "threshold_pct" | "penalty_amount" | "currency" | "require_proof" | "allow_screenshots" | "reminder_hour"
>;

export async function createBet(userId: string, input: BetInput, rules: string[] = []): Promise<string> {
  const id = newId();
  const inviteCode = await uniqueInviteCode();
  await tx(async () => {
    await run(
      `INSERT INTO bets (id, name, goal, created_by, start_date, end_date, timezone, threshold_pct, penalty_amount, currency,
                         require_proof, allow_screenshots, reminder_hour, invite_code, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id, input.name, input.goal, userId, input.start_date, input.end_date, input.timezone, input.threshold_pct,
      input.penalty_amount, input.currency, input.require_proof, input.allow_screenshots, input.reminder_hour,
      inviteCode, nowIso(),
    );
    await addMember(id, userId, "admin", todayIn(input.timezone, now()));
    for (const text of rules) await addRule(id, text);
  });
  return id;
}

async function uniqueInviteCode(): Promise<string> {
  for (;;) {
    const code = newInviteCode();
    if (!(await getBetByCode(code))) return code;
  }
}

export async function updateBet(id: string, input: Omit<BetInput, "start_date" | "timezone">) {
  await run(
    `UPDATE bets SET name = ?, goal = ?, end_date = ?, threshold_pct = ?, penalty_amount = ?, currency = ?,
                     require_proof = ?, allow_screenshots = ?, reminder_hour = ?
      WHERE id = ?`,
    input.name, input.goal, input.end_date, input.threshold_pct, input.penalty_amount, input.currency,
    input.require_proof, input.allow_screenshots, input.reminder_hour, id,
  );
}

/**
 * Permanently deletes a bet and everything in it, child tables first (nothing relies on cascades).
 * Returns the stored proof photos so the caller can delete them from storage.
 */
export async function deleteBet(betId: string): Promise<string[]> {
  const photos = (await all<{ proof_path: string }>("SELECT proof_path FROM check_ins WHERE bet_id = ? AND proof_path IS NOT NULL", betId)).map((p) => p.proof_path);
  await tx(async () => {
    await run("DELETE FROM check_in_votes WHERE check_in_id IN (SELECT id FROM check_ins WHERE bet_id = ?)", betId);
    for (const t of ["check_ins", "pauses", "bet_rules", "week_results", "week_finalizations", "month_results", "month_settlements", "transfers", "memberships", "notifications"]) {
      await run(`DELETE FROM ${t} WHERE bet_id = ?`, betId);
    }
    await run("DELETE FROM bets WHERE id = ?", betId);
  });
  return photos;
}

export async function addMember(betId: string, userId: string, role: "admin" | "member", joinedOn: Day) {
  await run("INSERT OR IGNORE INTO memberships (bet_id, user_id, role, joined_on) VALUES (?, ?, ?, ?)", betId, userId, role, joinedOn);
}

export async function setMemberGoal(betId: string, userId: string, goal: string | null) {
  await run("UPDATE memberships SET goal = ? WHERE bet_id = ? AND user_id = ?", goal, betId, userId);
}

// ---------- house rules ----------

export const MAX_RULES = 20;
export const MAX_RULE_LENGTH = 200;

export const listRules = (betId: string) =>
  all<Rule>("SELECT * FROM bet_rules WHERE bet_id = ? ORDER BY created_at, rowid", betId); // rules added together keep their order

export const getRule = (id: string) => get<Rule>("SELECT * FROM bet_rules WHERE id = ?", id);

export const countRules = async (betId: string) => (await get<{ n: number }>("SELECT COUNT(*) AS n FROM bet_rules WHERE bet_id = ?", betId))!.n;

export async function addRule(betId: string, text: string): Promise<string> {
  const id = newId();
  await run("INSERT INTO bet_rules (id, bet_id, text, created_at) VALUES (?, ?, ?, ?)", id, betId, text, nowIso());
  return id;
}

export const deleteRule = (id: string) => run("DELETE FROM bet_rules WHERE id = ?", id);

// ---------- check-ins & votes ----------

export const getCheckIn = (id: string) => get<CheckIn>("SELECT * FROM check_ins WHERE id = ?", id);

export const getCheckInFor = (betId: string, userId: string, day: Day) =>
  get<CheckIn>("SELECT * FROM check_ins WHERE bet_id = ? AND user_id = ? AND day = ?", betId, userId, day);

export async function insertCheckIn(c: Omit<CheckIn, "created_at" | "proof_removed_at">) {
  await run(
    `INSERT INTO check_ins (id, bet_id, user_id, day, note, proof_path, proof_mime, proof_source, proof_hash, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    c.id, c.bet_id, c.user_id, c.day, c.note, c.proof_path, c.proof_mime, c.proof_source, c.proof_hash, nowIso(),
  );
}

/** Fingerprints a new proof is compared against: everything this user ever posted, plus everyone's proofs in this bet. */
export const proofFingerprints = (betId: string, userId: string) =>
  all<{ proof_hash: string | null; day: Day; user_id: string; user_name: string; bet_name: string }>(
    `SELECT c.proof_hash, c.day, c.user_id, u.name AS user_name, b.name AS bet_name
       FROM check_ins c JOIN users u ON u.id = c.user_id JOIN bets b ON b.id = c.bet_id
      WHERE c.proof_hash IS NOT NULL AND (c.user_id = ? OR c.bet_id = ?)
      ORDER BY c.day DESC`,
    userId, betId,
  );

/** Proof photos whose check-in day is on or before `cutoff`, still stored. */
export const expiredProofs = (betId: string, cutoff: Day) =>
  all<{ id: string; proof_path: string }>(
    "SELECT id, proof_path FROM check_ins WHERE bet_id = ? AND day <= ? AND proof_path IS NOT NULL",
    betId, cutoff,
  );

/** Detaches a photo from its check-in. Returns false if another run already did it. */
export const markProofRemoved = async (id: string, stored: string) =>
  (await run("UPDATE check_ins SET proof_path = NULL, proof_removed_at = ? WHERE id = ? AND proof_path = ?", nowIso(), id, stored)).changes > 0;

export const deleteCheckIn = (id: string) =>
  tx(async () => {
    await run("DELETE FROM check_in_votes WHERE check_in_id = ?", id);
    await run("DELETE FROM check_ins WHERE id = ?", id);
  });

/**
 * Check-ins in a date range with their review: who approved or disputed, and whether each one is
 * completed (every other member approved), awaiting approval, rejected, or auto-approved when its week was scored.
 */
export async function listCheckIns(bet: Pick<Bet, "id" | "start_date" | "end_date">, from: Day, to: Day, viewerId: string | null = null): Promise<CheckInView[]> {
  const [members, finalized, rows] = await Promise.all([
    all<{ user_id: string; joined_on: Day }>("SELECT user_id, joined_on FROM memberships WHERE bet_id = ?", bet.id),
    all<{ week_start: Day }>("SELECT week_start FROM week_finalizations WHERE bet_id = ?", bet.id),
    all<Omit<CheckInView, "rejected" | "review" | "reviewers" | "approver_ids" | "rejecter_ids" | "approves" | "rejects"> & { approvers: string | null; rejecters: string | null }>(
      `SELECT c.*, u.name AS user_name, v.approvers, v.rejecters, v.my_vote
         FROM check_ins c
         JOIN users u ON u.id = c.user_id
         LEFT JOIN (
           SELECT check_in_id,
                  GROUP_CONCAT(CASE WHEN vote = 'approve' THEN voter_id END) AS approvers,
                  GROUP_CONCAT(CASE WHEN vote = 'reject' THEN voter_id END)  AS rejecters,
                  MAX(CASE WHEN voter_id = ? THEN vote END)                  AS my_vote
             FROM check_in_votes
            WHERE check_in_id IN (SELECT id FROM check_ins WHERE bet_id = ? AND day BETWEEN ? AND ?)
            GROUP BY check_in_id
         ) v ON v.check_in_id = c.id
        WHERE c.bet_id = ? AND c.day BETWEEN ? AND ?
        ORDER BY c.day DESC, c.created_at DESC`,
      viewerId, bet.id, from, to, bet.id, from, to,
    ),
  ]);
  const scored = new Set(finalized.map((w) => w.week_start));
  return rows.map(({ approvers, rejecters, ...r }) => {
    const reviewers = members.filter((m) => m.user_id !== r.user_id && m.joined_on <= r.day).map((m) => m.user_id);
    const approver_ids = (approvers?.split(",") ?? []).filter((id) => reviewers.includes(id));
    const rejecter_ids = (rejecters?.split(",") ?? []).filter((id) => reviewers.includes(id));
    const review = reviewStatus(approver_ids.length, rejecter_ids.length, reviewers.length, scored.has(weekStartOf(bet, r.day)));
    return {
      ...r, my_vote: (r.my_vote ?? null) as CheckInView["my_vote"],
      approves: approver_ids.length, rejects: rejecter_ids.length, reviewers, approver_ids, rejecter_ids, review, rejected: review === "rejected",
    };
  });
}

export async function setVote(checkInId: string, voterId: string, vote: "approve" | "reject" | null) {
  if (vote === null) await run("DELETE FROM check_in_votes WHERE check_in_id = ? AND voter_id = ?", checkInId, voterId);
  else
    await run(
      `INSERT INTO check_in_votes (check_in_id, voter_id, vote, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (check_in_id, voter_id) DO UPDATE SET vote = excluded.vote, created_at = excluded.created_at`,
      checkInId, voterId, vote, nowIso(),
    );
}

// ---------- pauses (bet-wide, set by the creator) ----------

export const listPauses = (betId: string, from: Day, to: Day) =>
  all<Pause>("SELECT * FROM pauses WHERE bet_id = ? AND user_id IS NULL AND day BETWEEN ? AND ? ORDER BY day", betId, from, to);

export const getPause = (id: string) => get<Pause>("SELECT * FROM pauses WHERE id = ? AND user_id IS NULL", id);

export const getPausedDay = (betId: string, day: Day) =>
  get<Pause>("SELECT * FROM pauses WHERE bet_id = ? AND user_id IS NULL AND day = ?", betId, day);

export async function insertPause(betId: string, day: Day, reason: string | null, createdBy: string) {
  await run(
    "INSERT OR IGNORE INTO pauses (id, bet_id, user_id, day, reason, created_by, created_at) VALUES (?, ?, NULL, ?, ?, ?, ?)",
    newId(), betId, day, reason, createdBy, nowIso(),
  );
}

export const deletePause = (id: string) => run("DELETE FROM pauses WHERE id = ?", id);

// ---------- results ----------

export const isWeekFinalized = async (bet: Bet, day: Day) =>
  !!(await get("SELECT 1 FROM week_finalizations WHERE bet_id = ? AND week_start = ?", bet.id, weekStartOf(bet, day)));

export const listFinalizedWeeks = (betId: string) =>
  all<{ week_start: Day; week_end: Day; threshold_pct: number; penalty_amount: number }>(
    "SELECT week_start, week_end, threshold_pct, penalty_amount FROM week_finalizations WHERE bet_id = ? ORDER BY week_start DESC",
    betId,
  );

export const listWeekResults = (betId: string) =>
  all<WeekResult & { name: string }>(
    `SELECT r.*, u.name FROM week_results r JOIN users u ON u.id = r.user_id
      WHERE r.bet_id = ? ORDER BY r.week_start DESC, r.rank IS NULL, r.rank, u.name`,
    betId,
  );

export const listSettlements = (betId: string) =>
  all<{ month: string; pool_total: number; rule: string; settled_at: string }>(
    "SELECT month, pool_total, rule, settled_at FROM month_settlements WHERE bet_id = ? ORDER BY month DESC",
    betId,
  );

export const listMonthResults = (betId: string) =>
  all<{ month: string; user_id: string; name: string; penalties: number; payout: number; net: number; score_pct: number | null }>(
    `SELECT r.*, u.name FROM month_results r JOIN users u ON u.id = r.user_id
      WHERE r.bet_id = ? ORDER BY r.month DESC, r.net DESC, u.name`,
    betId,
  );

export const listTransfers = (betId: string) =>
  all<Transfer & { from_name: string; to_name: string }>(
    `SELECT t.*, f.name AS from_name, o.name AS to_name
       FROM transfers t JOIN users f ON f.id = t.from_user JOIN users o ON o.id = t.to_user
      WHERE t.bet_id = ? ORDER BY t.month DESC, t.amount DESC`,
    betId,
  );

export const getTransfer = (id: string) => get<Transfer>("SELECT * FROM transfers WHERE id = ?", id);

export const markTransferPaid = (id: string) =>
  run("UPDATE transfers SET status = 'paid', paid_at = ? WHERE id = ? AND status = 'pending'", nowIso(), id);

/** The bet week `today` is in (the last week if the bet has ended), as 7 days from its start. */
export function currentWeek(bet: Bet) {
  const today = betToday(bet);
  const anchor = bet.end_date && today > bet.end_date ? bet.end_date : today;
  const from = weekStartOf(bet, anchor);
  return { today, from, to: addDays(from, 6) };
}

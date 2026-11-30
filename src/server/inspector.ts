// Appointing a bet's inspector. There is at most one, and it's permanent once accepted.
//  - The owner (the creator, while there's no inspector) asks a member; that member accepts or declines.
//  - Or the creator takes the role themselves.
// Accepting moves the bet's rights to the inspector (see domain/roles.ts).

import type { Day } from "@/domain/dates";
import { sitOutFrom } from "@/domain/roles";
import { get, run, tx } from "./db";

/** Asks `nomineeId` to be the inspector (replacing any earlier, unanswered ask). False if the bet already has one. */
export async function nominate(betId: string, nomineeId: string): Promise<boolean> {
  return (await run("UPDATE bets SET inspector_nominee = ? WHERE id = ? AND inspector_id IS NULL", nomineeId, betId)).changes > 0;
}

/** Withdraws the ask (or declines it, when `nomineeId` is the person asked). */
export async function clearNomination(betId: string, nomineeId?: string): Promise<boolean> {
  return nomineeId
    ? (await run("UPDATE bets SET inspector_nominee = NULL WHERE id = ? AND inspector_nominee = ?", betId, nomineeId)).changes > 0
    : (await run("UPDATE bets SET inspector_nominee = NULL WHERE id = ? AND inspector_nominee IS NOT NULL", betId)).changes > 0;
}

/**
 * Makes `userId` the inspector from `today`: either the person who was asked (`via: "accept"`) or the creator
 * taking the role (`via: "self"`). Atomic, so two people can never both become inspector.
 * If they don't take part, their days stop counting (see sitOutFrom). Returns false if the bet already has an inspector.
 */
export function becomeInspector(betId: string, userId: string, via: "accept" | "self", plays: boolean, today: Day): Promise<boolean> {
  return tx(async () => {
    const res = await run(
      `UPDATE bets SET inspector_id = ?, inspector_since = ?, inspector_nominee = NULL
        WHERE id = ? AND inspector_id IS NULL AND ${via === "accept" ? "inspector_nominee" : "created_by"} = ?`,
      userId, today, betId, userId,
    );
    if (res.changes === 0) return false;
    if (!plays) {
      const m = (await get<{ joined_on: Day; checked_in: number }>(
        `SELECT joined_on, EXISTS (SELECT 1 FROM check_ins WHERE bet_id = ? AND user_id = ?) AS checked_in
           FROM memberships WHERE bet_id = ? AND user_id = ?`,
        betId, userId, betId, userId,
      ))!;
      await run("UPDATE memberships SET active_until = ? WHERE bet_id = ? AND user_id = ?", sitOutFrom(today, m.joined_on, !!m.checked_in), betId, userId);
    }
    return true;
  });
}

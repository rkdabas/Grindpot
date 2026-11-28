import { notFound } from "next/navigation";
import { cache } from "react";
import { requireUser } from "./auth";
import { runJobsForBet } from "./jobs";
import { getBet, getMembership } from "./repo";
import type { Bet } from "./types";

/** Only the person who created a bet can change its settings and rules, or pause it. */
export const isCreator = (bet: Bet, userId: string) => bet.created_by === userId;

/** The signed-in user must be a member of the bet, otherwise 404 (don't reveal that it exists). */
export async function requireMember(betId: string) {
  const user = await requireUser();
  const bet = await getBet(betId);
  const member = bet ? await getMembership(betId, user.id) : undefined;
  if (!bet || !member) notFound();
  return { user, bet, member };
}

/** For pages: also catch up on any due week/month finalization before rendering. */
export const loadBetPage = cache(async (betId: string) => {
  await requireMember(betId);
  await runJobsForBet(betId);
  return requireMember(betId);
});

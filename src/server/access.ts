import { notFound } from "next/navigation";
import { after } from "next/server";
import { cache } from "react";
import { requireUser } from "./auth";
import { catchUpJobsForBet } from "./jobs";
import { getBet, getMembership } from "./repo";

/** The bet's owner changes its settings and rules, pauses it and can delete it: the inspector once there is one, else the creator. */
export { isInspector, isOwner, ownerOf } from "@/domain/roles";

/** The signed-in user must be a member of the bet, otherwise 404 (don't reveal that it exists). Memoized per request. */
export const requireMember = cache(async (betId: string) => {
  const user = await requireUser();
  const bet = await getBet(betId);
  const member = bet ? await getMembership(betId, user.id) : undefined;
  if (!bet || !member) notFound();
  return { user, bet, member };
});

/** For pages: check access, then catch up on due jobs after the response is sent (throttled), so pages never wait for them. */
export const loadBetPage = cache(async (betId: string) => {
  const access = await requireMember(betId);
  after(() => catchUpJobsForBet(betId));
  return access;
});

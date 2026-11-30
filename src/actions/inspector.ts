"use server";

// Appointing the bet's inspector: the owner asks a member, who accepts (choosing whether to take part) or declines.
// The creator can also take the role. Once there's an inspector, they own the bet.

import { revalidatePath } from "next/cache";
import { str, type FormState } from "@/lib/forms";
import { isOwner, requireMember } from "@/server/access";
import { becomeInspector, clearNomination, nominate } from "@/server/inspector";
import { notify } from "@/server/notify";
import { betToday, getMembership, listMembers } from "@/server/repo";
import type { Bet, User } from "@/server/types";

const refresh = (betId: string) => {
  revalidatePath(`/bets/${betId}`, "layout");
  revalidatePath("/");
};

/** Owner, while there's no inspector: ask a member to be the inspector. */
export async function nominateInspectorAction(betId: string, _: FormState, fd: FormData): Promise<FormState> {
  const { user, bet } = await requireMember(betId);
  if (bet.inspector_id) return { error: "This bet already has an inspector." };
  if (!isOwner(bet, user.id)) return { error: "Only the person who created this bet can appoint the inspector." };
  const nomineeId = str(fd, "user_id");
  if (!nomineeId || nomineeId === user.id) return { error: "Pick another member, or become the inspector yourself below." };
  const nominee = await getMembership(bet.id, nomineeId);
  if (!nominee) return { error: "That person isn't in this bet. They need to join with the invite code first." };
  if (!(await nominate(bet.id, nomineeId))) return { error: "This bet already has an inspector." };
  await notify({
    userIds: [nomineeId],
    betId: bet.id,
    type: "inspector_asked",
    title: `${user.name} asked you to be the inspector of ${bet.name}`,
    body: "The inspector approves or rejects every check-in and runs the bet. You choose whether to take part yourself. Accept or decline in Settings.",
    link: `/bets/${bet.id}/settings#inspector`,
  });
  refresh(bet.id);
  return { ok: true, message: `Asked ${nominee.name}. They become the inspector when they accept.` };
}

/** Owner: withdraw the unanswered ask. */
export async function cancelNominationAction(betId: string): Promise<void> {
  const { user, bet } = await requireMember(betId);
  if (bet.inspector_id || !isOwner(bet, user.id) || !bet.inspector_nominee) return;
  const nomineeId = bet.inspector_nominee;
  if (await clearNomination(bet.id)) {
    await notify({
      userIds: [nomineeId],
      betId: bet.id,
      type: "inspector_answer",
      title: `${bet.name}: inspector request withdrawn`,
      body: `${user.name} withdrew the request for you to be the inspector.`,
      link: `/bets/${bet.id}`,
    });
  }
  refresh(bet.id);
}

/** The person asked: decline. */
export async function declineInspectorAction(betId: string): Promise<void> {
  const { user, bet } = await requireMember(betId);
  if (await clearNomination(bet.id, user.id)) {
    await notify({
      userIds: [bet.created_by],
      betId: bet.id,
      type: "inspector_answer",
      title: `${user.name} declined to be the inspector`,
      body: `${bet.name} still has no inspector, so members keep reviewing each other's check-ins. You can ask someone else in Settings.`,
      link: `/bets/${bet.id}/settings#inspector`,
    });
  }
  refresh(bet.id);
}

/** The person asked: accept, choosing whether to take part. */
export async function acceptInspectorAction(betId: string, _: FormState, fd: FormData): Promise<FormState> {
  const { user, bet } = await requireMember(betId);
  if (bet.inspector_id) return { error: "This bet already has an inspector." };
  if (bet.inspector_nominee !== user.id) return { error: "You haven't been asked to be the inspector of this bet." };
  const plays = fd.get("plays") === "1";
  if (!(await becomeInspector(bet.id, user.id, "accept", plays, betToday(bet)))) return { error: "This bet already has an inspector." };
  await announce(bet, user, plays);
  refresh(bet.id);
  return { ok: true, message: "You're the inspector now." };
}

/** Creator, while there's no inspector: take the role yourself. */
export async function becomeInspectorAction(betId: string, _: FormState, fd: FormData): Promise<FormState> {
  const { user, bet } = await requireMember(betId);
  if (bet.inspector_id) return { error: "This bet already has an inspector." };
  if (bet.created_by !== user.id) return { error: "Only the person who created this bet can appoint the inspector." };
  const plays = fd.get("plays") === "1";
  if (!(await becomeInspector(bet.id, user.id, "self", plays, betToday(bet)))) return { error: "This bet already has an inspector." };
  await announce(bet, user, plays);
  refresh(bet.id);
  return { ok: true, message: "You're the inspector now." };
}

async function announce(bet: Bet, inspector: User, plays: boolean) {
  await notify({
    userIds: (await listMembers(bet.id)).map((m) => m.user_id).filter((id) => id !== inspector.id),
    betId: bet.id,
    type: "inspector_appointed",
    title: `${inspector.name} is the inspector of ${bet.name}`,
    body:
      `From today ${inspector.name.split(" ")[0]} approves or rejects every check-in and runs the bet (rules, pauses, settings). ` +
      (plays ? "They're also taking part, so their own check-ins are reviewed by the rest of you." : "They aren't taking part, so they aren't scored."),
    link: `/bets/${bet.id}`,
  });
}

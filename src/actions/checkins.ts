"use server";

import { revalidatePath } from "next/cache";
import { formatDay } from "@/domain/dates";
import { findDuplicate, isFingerprint } from "@/domain/fingerprint";
import { playsOn, reviewersOf } from "@/domain/roles";
import { str, type FormState } from "@/lib/forms";
import { requireMember } from "@/server/access";
import { newId } from "@/server/ids";
import { notify } from "@/server/notify";
import {
  betToday, deleteCheckIn, getCheckIn, getCheckInFor, getPausedDay,
  insertCheckIn, isWeekFinalized, listCheckIns, listMembers, proofFingerprints, setVote,
} from "@/server/repo";
import { deleteProof, MAX_PROOF_BYTES, saveProof } from "@/server/storage";

export async function postCheckIn(betId: string, _: FormState, fd: FormData): Promise<FormState> {
  const { user, bet, member } = await requireMember(betId);
  const today = betToday(bet);
  if (!playsOn(member, today)) return { error: "You're the inspector and not taking part, so there's nothing for you to post." };
  if (today < bet.start_date) return { error: `The bet starts on ${formatDay(bet.start_date)}.` };
  if (bet.end_date && today > bet.end_date) return { error: "This bet has ended." };
  if (await getPausedDay(bet.id, today)) return { error: "The bet is paused today. No check-in needed." };
  if (await getCheckInFor(bet.id, user.id, today)) return { error: "You've already checked in today." };

  const note = str(fd, "note").slice(0, 280) || null;
  const file = fd.get("proof");
  const hasFile = file instanceof File && file.size > 0;
  if (!hasFile && bet.require_proof) return { error: "Take a photo as proof." };
  if (hasFile && file.size > MAX_PROOF_BYTES) return { error: "That image is too big (max 8 MB)." };

  // Live proof: the photo comes from the in-app camera (or a screenshot, if the bet allows it),
  // with a fingerprint computed in the browser so reused pictures can be caught.
  const source = str(fd, "proof_source");
  const hash = str(fd, "proof_hash");
  if (hasFile) {
    if (source !== "camera" && source !== "screenshot") return { error: "Take the photo with the in-app camera." };
    if (source === "screenshot" && !bet.allow_screenshots) return { error: "This bet only accepts photos taken with the in-app camera." };
    if (!isFingerprint(hash)) return { error: "Couldn't read that photo. Please take it again." };
    const dup = findDuplicate(hash, await proofFingerprints(bet.id, user.id));
    if (dup) {
      const where =
        dup.user_id === user.id
          ? `the photo you posted on ${formatDay(dup.day)}${dup.bet_name !== bet.name ? ` in ${dup.bet_name}` : ""}`
          : `${dup.user_name}'s photo from ${formatDay(dup.day)}`;
      return { error: `This looks like ${where}. Take a new photo for today.` };
    }
  }

  const id = newId();
  let proof: { path: string; mime: string } | null = null;
  if (hasFile) {
    try {
      proof = await saveProof(bet.id, new Uint8Array(await file.arrayBuffer()));
    } catch (err) {
      return { error: (err as Error).message };
    }
  }

  try {
    await insertCheckIn({
      id, bet_id: bet.id, user_id: user.id, day: today, note,
      proof_path: proof?.path ?? null, proof_mime: proof?.mime ?? null,
      proof_source: hasFile ? (source as "camera" | "screenshot") : null,
      proof_hash: hasFile ? hash : null,
    });
  } catch {
    await deleteProof(proof?.path ?? null);
    return { error: "You've already checked in today." };
  }

  // The people who review it are asked to; everyone else just hears about it.
  const members = await listMembers(bet.id);
  const reviewers = reviewersOf({ user_id: user.id, day: today }, bet, members);
  const byInspector = reviewers.length === 1 && reviewers[0] === bet.inspector_id;
  const who = byInspector ? "the inspector approves" : "everyone approves";
  await notify({
    userIds: reviewers,
    betId: bet.id,
    type: "check_in",
    title: `${user.name} checked in. Approve it?`,
    body: note ? `${bet.name}: "${note}"` : `${bet.name}: proof posted for today. It's completed once ${who}.`,
    link: `/bets/${bet.id}#feed`,
  });
  await notify({
    userIds: members.map((m) => m.user_id).filter((uid) => uid !== user.id && !reviewers.includes(uid)),
    betId: bet.id,
    type: "check_in",
    title: `${user.name} checked in`,
    body: note ? `${bet.name}: "${note}"` : `${bet.name}: proof posted for today.`,
    link: `/bets/${bet.id}#feed`,
  });
  revalidatePath(`/bets/${bet.id}`, "layout");
  return { ok: true, message: `Checked in. It turns green once ${who}.` };
}

export async function undoCheckIn(betId: string, checkInId: string): Promise<void> {
  const { user, bet } = await requireMember(betId);
  const ci = await getCheckIn(checkInId);
  if (!ci || ci.bet_id !== bet.id || ci.user_id !== user.id || ci.day !== betToday(bet)) return;
  await deleteCheckIn(ci.id);
  await deleteProof(ci.proof_path);
  revalidatePath(`/bets/${bet.id}`, "layout");
}

/** Approve or dispute someone else's proof (only the people who review it: the inspector, or the other members). Voting the same way twice clears your vote. */
export async function voteOnCheckIn(betId: string, checkInId: string, vote: "approve" | "reject"): Promise<void> {
  const { user, bet } = await requireMember(betId);
  const ci = await getCheckIn(checkInId);
  if (!ci || ci.bet_id !== bet.id || ci.user_id === user.id || (await isWeekFinalized(bet, ci.day))) return;

  const view = async () => (await listCheckIns(bet, ci.day, ci.day, user.id)).find((c) => c.id === ci.id)!;
  const before = await view();
  if (!before.reviewers.includes(user.id)) return; // joined after that day
  const next = before.my_vote === vote ? null : vote;
  await setVote(ci.id, user.id, next);
  const after = await view();

  const day = formatDay(ci.day);
  const base = { userIds: [ci.user_id], betId: bet.id, link: `/bets/${bet.id}#feed` };
  const byInspector = before.reviewers.length === 1 && before.reviewers[0] === bet.inspector_id;
  if (before.review !== "rejected" && after.review === "rejected") {
    await notify({ ...base, type: "rejected", title: `Check-in rejected: ${bet.name}`, body: `${byInspector ? `${user.name}, the inspector,` : "The group"} rejected your proof for ${day}. It now counts as a miss.` });
  } else if (before.review === "rejected" && after.review !== "rejected") {
    await notify({ ...base, type: "rejected", title: `Check-in restored: ${bet.name}`, body: `Your proof for ${day} counts again.` });
  } else if (before.review !== "completed" && after.review === "completed") {
    await notify({ ...base, type: "approved", title: `Completed ✓ ${bet.name}`, body: byInspector ? `${user.name}, the inspector, approved your proof for ${day}.` : `Everyone approved your proof for ${day}.` });
  } else if (next === "reject") {
    await notify({ ...base, type: "dispute", title: `${user.name} disputed your check-in`, body: `${bet.name}, ${day}. If enough members agree, it won't count.` });
  }
  revalidatePath(`/bets/${bet.id}`, "layout");
}

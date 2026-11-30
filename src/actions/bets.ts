"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isValidDay, isValidTimeZone, todayIn } from "@/domain/dates";
import { inRange, int, str, type FormState } from "@/lib/forms";
import { isOwner, requireMember } from "@/server/access";
import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { notify } from "@/server/notify";
import { deleteImage } from "@/server/storage";
import {
  addMember, betToday, createBet, deleteBet, getBetByCode, getMembership, listMembers, MAX_RULE_LENGTH, MAX_RULES, setMemberGoal, updateBet,
  type BetInput,
} from "@/server/repo";

type Parsed = { value: BetInput } | { error: string };

function parseBetForm(fd: FormData, today: string, creating: boolean, timezone: string): Parsed {
  const name = str(fd, "name");
  const goal = str(fd, "goal");
  const start = creating ? str(fd, "start_date") : today;
  const end = str(fd, "end_date") || null;
  const threshold = int(fd, "threshold_pct");
  const penalty = int(fd, "penalty_amount");
  const currency = str(fd, "currency") || "₹";
  const reminderHour = int(fd, "reminder_hour");

  if (!name || name.length > 60) return { error: "Give the bet a name (up to 60 characters)." };
  if (!goal || goal.length > 200) return { error: "Describe the daily goal (up to 200 characters)." };
  if (creating && (!isValidDay(start) || start < today)) return { error: "Start date can't be in the past." };
  if (end !== null && (!isValidDay(end) || end < start || end < today)) return { error: "End date must be after the start date and not in the past." };
  if (!inRange(threshold, 1, 100)) return { error: "Weekly threshold must be between 1 and 100%." };
  if (!inRange(penalty, 0, 10_000_000)) return { error: "Penalty must be a whole amount, 0 or more." };
  if ([...currency].length > 4) return { error: "Currency symbol is too long." };
  if (!inRange(reminderHour, 0, 23)) return { error: "Pick a reminder time." };

  return {
    value: {
      name, goal, start_date: start, end_date: end, timezone,
      threshold_pct: threshold, penalty_amount: penalty, currency,
      require_proof: fd.get("require_proof") ? 1 : 0, allow_screenshots: fd.get("allow_screenshots") ? 1 : 0, reminder_hour: reminderHour,
    },
  };
}

export async function createBetAction(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const tz = str(fd, "timezone");
  if (!isValidTimeZone(tz)) return { error: "Unknown timezone." };
  const parsed = parseBetForm(fd, todayIn(tz, now()), true, tz);
  if ("error" in parsed) return parsed;
  // House rules: one per line.
  const rules = str(fd, "rules").split("\n").map((r) => r.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").replace(/\s+/g, " ").trim()).filter(Boolean);
  if (rules.length > MAX_RULES) return { error: `A bet can have up to ${MAX_RULES} rules.` };
  if (rules.some((r) => r.length > MAX_RULE_LENGTH)) return { error: `Keep each rule under ${MAX_RULE_LENGTH} characters.` };
  const id = await createBet(user.id, parsed.value, rules);
  redirect(`/bets/${id}/settings?created=1`);
}

export async function updateBetAction(betId: string, _: FormState, fd: FormData): Promise<FormState> {
  const { user, bet } = await requireMember(betId);
  if (!isOwner(bet, user.id)) return { error: bet.inspector_id ? "Only the inspector can change this bet's settings." : "Only the person who created this bet can change its settings." };
  const parsed = parseBetForm(fd, betToday(bet), false, bet.timezone);
  if ("error" in parsed) return parsed;
  await updateBet(bet.id, parsed.value);
  revalidatePath(`/bets/${bet.id}`, "layout");
  return { ok: true, message: "Saved. The new pass mark and penalty apply to weeks that haven't been scored yet." };
}

export async function updateGoalAction(betId: string, _: FormState, fd: FormData): Promise<FormState> {
  const { user, bet } = await requireMember(betId);
  const goal = str(fd, "goal");
  if (goal.length > 200) return { error: "Keep it under 200 characters." };
  await setMemberGoal(bet.id, user.id, goal || null);
  revalidatePath(`/bets/${bet.id}`, "layout");
  return { ok: true, message: "Goal updated." };
}

export async function findBetByCode(_: FormState, fd: FormData): Promise<FormState> {
  await requireUser();
  const code = str(fd, "code").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!code || !(await getBetByCode(code))) return { error: "No bet found with that code." };
  redirect(`/join/${code}`);
}

export async function joinBet(code: string): Promise<void> {
  const user = await requireUser();
  const bet = await getBetByCode(code);
  if (!bet) redirect("/");
  if (!(await getMembership(bet.id, user.id))) {
    const others = (await listMembers(bet.id)).map((m) => m.user_id);
    await addMember(bet.id, user.id, "member", betToday(bet));
    await notify({
      userIds: others,
      betId: bet.id,
      type: "member_joined",
      title: `${user.name} joined ${bet.name}`,
      body: "There's a new challenger. Say hi!",
      link: `/bets/${bet.id}`,
    });
  }
  redirect(`/bets/${bet.id}`);
}

/** Owner only (the inspector, or the creator if there's none): permanently delete the bet for everyone (the UI asks to confirm first). */
export async function deleteBetAction(betId: string): Promise<void> {
  const { user, bet } = await requireMember(betId);
  if (!isOwner(bet, user.id)) return;
  const others = (await listMembers(bet.id)).map((m) => m.user_id).filter((id) => id !== user.id);
  const photos = await deleteBet(bet.id);
  await Promise.allSettled(photos.map((p) => deleteImage(p)));
  await notify({
    userIds: others,
    betId: null,
    type: "bet_deleted",
    title: `${bet.name} was deleted`,
    body: `${user.name} deleted the bet, along with its check-ins, scores and pool.`,
  });
  revalidatePath("/", "layout");
  redirect(`/bets?deleted=${encodeURIComponent(bet.name)}`);
}

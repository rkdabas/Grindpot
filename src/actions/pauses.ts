"use server";

// Pausing is bet-wide: the bet's owner (the inspector, or the creator if there's none) pauses a day (or a run of days) for everyone,
// and those days count neither for nor against anyone. Members can't pause.

import { revalidatePath } from "next/cache";
import { daysBetween, diffDays, formatDay, formatRange, isValidDay } from "@/domain/dates";
import { str, type FormState } from "@/lib/forms";
import { isOwner, requireMember } from "@/server/access";
import { tx } from "@/server/db";
import { notify } from "@/server/notify";
import { betToday, deletePause, getPause, getPausedDay, insertPause, listMembers } from "@/server/repo";

const MAX_PAUSE_RUN = 31;

export async function pauseDays(betId: string, _: FormState, fd: FormData): Promise<FormState> {
  const { user, bet } = await requireMember(betId);
  if (!isOwner(bet, user.id)) return { error: bet.inspector_id ? "Only the inspector can pause this bet." : "Only the person who created this bet can pause it." };
  const today = betToday(bet);
  const from = str(fd, "from");
  const to = str(fd, "to") || from;
  const reason = str(fd, "reason").slice(0, 120) || null;

  if (!isValidDay(from) || !isValidDay(to)) return { error: "Pick a valid date." };
  if (from < today) return { error: "You can only pause today or a future day." };
  if (to < from) return { error: "The last day can't be before the first day." };
  if (diffDays(to, from) >= MAX_PAUSE_RUN) return { error: `Pause at most ${MAX_PAUSE_RUN} days at a time.` };
  if (from < bet.start_date || (bet.end_date && to > bet.end_date)) return { error: "Those days are outside the bet." };

  const days: string[] = [];
  for (const d of daysBetween(from, to)) if (!(await getPausedDay(bet.id, d))) days.push(d);
  if (days.length === 0) return { error: from === to ? "That day is already paused." : "Those days are already paused." };
  await tx(async () => {
    for (const d of days) await insertPause(bet.id, d, reason, user.id);
  });

  const when = days.length === 1 ? (days[0] === today ? "today" : formatDay(days[0])) : formatRange(from, to);
  await notify({
    userIds: (await listMembers(bet.id)).map((m) => m.user_id).filter((id) => id !== user.id),
    betId: bet.id,
    type: "pause",
    title: when === "today" ? `${bet.name} is paused today` : `${bet.name} is paused: ${when}`,
    body: `${user.name} paused the bet for everyone${reason ? `: ${reason}` : ""}. Nobody needs to check in, and ${days.length === 1 ? "the day doesn't" : "those days don't"} count.`,
    link: `/bets/${bet.id}/calendar`,
  });
  revalidatePath(`/bets/${bet.id}`, "layout");
  return { ok: true, message: `Paused ${when} for everyone.` };
}

export async function unpauseDay(betId: string, pauseId: string): Promise<void> {
  const { user, bet } = await requireMember(betId);
  if (!isOwner(bet, user.id)) return;
  const p = await getPause(pauseId);
  if (!p || p.bet_id !== bet.id || p.day < betToday(bet)) return;
  await deletePause(p.id);
  const today = betToday(bet);
  await notify({
    userIds: (await listMembers(bet.id)).map((m) => m.user_id).filter((id) => id !== user.id),
    betId: bet.id,
    type: "pause",
    title: `${bet.name}: ${p.day === today ? "today" : formatDay(p.day)} is back on`,
    body: `${user.name} removed the pause. ${p.day === today ? "Today" : "That day"} counts again, so remember to check in.`,
    link: `/bets/${bet.id}/calendar`,
  });
  revalidatePath(`/bets/${bet.id}`, "layout");
}

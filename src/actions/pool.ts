"use server";

// Settling the pool: every member taps Settle. The last approval resets the pool to 0 and saves the amounts in history.

import { revalidatePath } from "next/cache";
import { formatMoney } from "@/lib/format";
import type { FormState } from "@/lib/forms";
import { requireMember } from "@/server/access";
import { notify } from "@/server/notify";
import { approveSettle, withdrawSettle } from "@/server/pool";
import { listMembers } from "@/server/repo";

export async function approveSettleAction(betId: string, _: FormState): Promise<FormState> {
  const { user, bet } = await requireMember(betId);
  const result = await approveSettle(bet.id, user.id);
  const money = (n: number) => formatMoney(n, bet.currency);
  const others = (await listMembers(bet.id)).map((m) => m.user_id).filter((id) => id !== user.id);
  const link = `/bets/${bet.id}/pool`;

  if (result.status === "empty") return { error: "The pool is empty, so there's nothing to settle yet." };

  if (result.status === "settled") {
    await notify({
      userIds: others,
      betId: bet.id,
      type: "pool_settled",
      title: `${bet.name}: pool settled`,
      body: `Everyone approved, ${user.name} last. ${money(result.total)} was settled and the pool is back to ${money(0)}. The amounts are saved in the pool history.`,
      link,
      dedupeKey: `settled:${result.settlementId}`,
    });
    revalidatePath(`/bets/${bet.id}`, "layout");
    revalidatePath("/");
    return { ok: true, message: `Settled ${money(result.total)}. The pool is back to ${money(0)}.` };
  }

  if (result.first) {
    await notify({
      userIds: others,
      betId: bet.id,
      type: "settle_requested",
      title: `${bet.name}: ${user.name} wants to settle the pool`,
      body: `${money(result.total)} is in the pool. It settles when every member approves. Open the Pool tab to approve.`,
      link,
    });
  }
  revalidatePath(`/bets/${bet.id}`, "layout");
  revalidatePath("/");
  const left = result.members - result.approved;
  return { ok: true, message: `Approved. Waiting for ${left} more member${left === 1 ? "" : "s"}.` };
}

export async function withdrawSettleAction(betId: string): Promise<void> {
  const { user, bet } = await requireMember(betId);
  if (await withdrawSettle(bet.id, user.id)) {
    revalidatePath(`/bets/${bet.id}`, "layout");
    revalidatePath("/");
  }
}

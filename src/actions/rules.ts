"use server";

// House rules: free-text rules the bet's owner (the inspector, or the creator if there's none) adds and removes, e.g. "The photo must show the gym clock".
// They're shown to every member; the scoring rules (pass mark, penalty) live in the bet settings.

import { revalidatePath } from "next/cache";
import { str, type FormState } from "@/lib/forms";
import { isOwner, requireMember } from "@/server/access";
import { notify } from "@/server/notify";
import { addRule, countRules, deleteRule, getRule, listMembers, MAX_RULE_LENGTH, MAX_RULES } from "@/server/repo";

export async function addRuleAction(betId: string, _: FormState, fd: FormData): Promise<FormState> {
  const { user, bet } = await requireMember(betId);
  if (!isOwner(bet, user.id)) return { error: bet.inspector_id ? "Only the inspector can change this bet's rules." : "Only the person who created this bet can change its rules." };
  const text = str(fd, "text").replace(/\s+/g, " ");
  if (!text) return { error: "Write the rule first." };
  if (text.length > MAX_RULE_LENGTH) return { error: `Keep each rule under ${MAX_RULE_LENGTH} characters.` };
  if ((await countRules(bet.id)) >= MAX_RULES) return { error: `A bet can have up to ${MAX_RULES} rules. Remove one first.` };

  await addRule(bet.id, text);
  await notify({
    userIds: (await listMembers(bet.id)).map((m) => m.user_id).filter((id) => id !== user.id),
    betId: bet.id,
    type: "rules_changed",
    title: `New rule in ${bet.name}`,
    body: `${user.name} added: "${text}"`,
    link: `/bets/${bet.id}#rules`,
  });
  revalidatePath(`/bets/${bet.id}`, "layout");
  return { ok: true, message: "Rule added. Everyone in the bet was notified." };
}

export async function removeRuleAction(betId: string, ruleId: string): Promise<void> {
  const { user, bet } = await requireMember(betId);
  if (!isOwner(bet, user.id)) return;
  const rule = await getRule(ruleId);
  if (!rule || rule.bet_id !== bet.id) return;
  await deleteRule(rule.id);
  await notify({
    userIds: (await listMembers(bet.id)).map((m) => m.user_id).filter((id) => id !== user.id),
    betId: bet.id,
    type: "rules_changed",
    title: `Rule removed in ${bet.name}`,
    body: `${user.name} removed: "${rule.text}"`,
    link: `/bets/${bet.id}#rules`,
  });
  revalidatePath(`/bets/${bet.id}`, "layout");
}

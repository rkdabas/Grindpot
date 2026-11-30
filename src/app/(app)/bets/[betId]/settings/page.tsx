import { deleteBetAction, updateBetAction, updateGoalAction } from "@/actions/bets";
import { acceptInspectorAction, becomeInspectorAction, cancelNominationAction, declineInspectorAction, nominateInspectorAction } from "@/actions/inspector";
import { addRuleAction, removeRuleAction } from "@/actions/rules";
import { BetForm } from "@/components/BetForm";
import { DeleteBetButton } from "@/components/DeleteBetButton";
import { ActionForm, CopyButton, SubmitButton } from "@/components/forms";
import { Badge, Card, CardHeader, Notice } from "@/components/ui";
import { RoleBadge } from "@/components/RoleBadge";
import { UserAvatar } from "@/components/UserAvatar";
import { formatDay } from "@/domain/dates";
import { isPlaying } from "@/domain/roles";
import { isOwner, loadBetPage } from "@/server/access";
import { betToday, listMembers, listRules, MAX_RULE_LENGTH, MAX_RULES } from "@/server/repo";
import type { Bet, Member, User } from "@/server/types";

export default async function SettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ betId: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const { user, bet, member } = await loadBetPage((await params).betId);
  const created = (await searchParams).created === "1";
  const members = await listMembers(bet.id);
  // The owner has the bet's rights: the inspector once there is one, otherwise the creator.
  const owner = isOwner(bet, user.id);
  const ownerLabel = bet.inspector_id
    ? `${members.find((m) => m.user_id === bet.inspector_id)?.name ?? "The inspector"}, the inspector,`
    : `${members.find((m) => m.user_id === bet.created_by)?.name ?? "The creator"}, who created this bet,`;
  const rules = await listRules(bet.id);
  const joinPath = `/join/${bet.invite_code}`;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-5">
        {created && <Notice tone="ok">🎉 Bet created! Share the invite code below so your friends can join.</Notice>}

        <Card>
          <CardHeader title="Invite friends" subtitle="Anyone with the code or link can join this bet." />
          <div className="flex flex-wrap items-center gap-3">
            <span className="rounded-xl bg-surface-2 px-4 py-2 font-mono text-2xl font-bold tracking-[0.3em]">{bet.invite_code}</span>
            <CopyButton text={bet.invite_code} label="Copy code" />
            <CopyButton text={joinPath} label="Copy invite link" />
          </div>
        </Card>

        <InspectorCard bet={bet} user={user} members={members} />

        <Card id="rules">
          <CardHeader
            title="House rules"
            subtitle={owner ? "Add the rules everyone has to follow. Members are notified when you add or remove one." : `Only ${ownerLabel} can change the rules.`}
          />
          {rules.length === 0 ? (
            <p className="text-sm text-muted">No house rules yet.</p>
          ) : (
            <ol className="divide-y rounded-xl border">
              {rules.map((r, i) => (
                <li key={r.id} className="flex items-start gap-3 px-3 py-2.5 text-sm">
                  <span className="w-5 shrink-0 pt-0.5 text-right text-xs font-semibold text-muted tabular-nums">{i + 1}.</span>
                  <span className="min-w-0 flex-1 break-words">{r.text}</span>
                  {owner && (
                    <form action={removeRuleAction.bind(null, bet.id, r.id)}>
                      <SubmitButton variant="ghost" size="sm" pendingText="…">Remove</SubmitButton>
                    </form>
                  )}
                </li>
              ))}
            </ol>
          )}
          {owner && rules.length < MAX_RULES && (
            <ActionForm action={addRuleAction.bind(null, bet.id)} className="mt-3" resetOnSuccess>
              <div className="flex gap-2">
                <input name="text" required maxLength={MAX_RULE_LENGTH} placeholder="e.g. The photo must show the gym clock" className="input" aria-label="New rule" />
                <SubmitButton variant="secondary" pendingText="Adding…">Add rule</SubmitButton>
              </div>
            </ActionForm>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Bet settings"
            subtitle={owner ? "The pass mark and penalty apply to weeks that haven't been scored yet." : `Only ${ownerLabel} can change these.`}
          />
          <BetForm
            action={updateBetAction.bind(null, bet.id)}
            creating={false}
            minDate={betToday(bet)}
            submitLabel="Save settings"
            disabled={!owner}
            defaults={{
              name: bet.name,
              goal: bet.goal,
              start_date: bet.start_date,
              end_date: bet.end_date,
              threshold_pct: bet.threshold_pct,
              penalty_amount: bet.penalty_amount,
              currency: bet.currency,
              require_proof: !!bet.require_proof,
              allow_screenshots: !!bet.allow_screenshots,
              reminder_hour: bet.reminder_hour,
            }}
          />
          <p className="mt-4 text-xs text-muted">
            Started {formatDay(bet.start_date)} · timezone {bet.timezone}
          </p>
        </Card>
      </div>

      <aside className="space-y-5">
        <Card>
          <CardHeader title="Your personal goal" subtitle="Optional. Shown next to your name, e.g. 'Leg day Mon/Thu'." />
          <ActionForm action={updateGoalAction.bind(null, bet.id)}>
            <input name="goal" maxLength={200} defaultValue={member.goal ?? ""} placeholder={bet.goal} className="input" />
            <SubmitButton variant="secondary" size="sm">Save goal</SubmitButton>
          </ActionForm>
        </Card>

        <Card>
          <CardHeader title={`Members · ${members.length}`} />
          <ul className="space-y-3">
            {members.map((m) => (
              <li key={m.user_id} className="flex items-center gap-2.5">
                <UserAvatar name={m.name} id={m.user_id} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{m.name}</div>
                  <div className="truncate text-xs text-muted">
                    {m.user_id === bet.inspector_id && !isPlaying(m) ? "Not taking part" : `Joined ${formatDay(m.joined_on)}${m.goal ? ` · ${m.goal}` : ""}`}
                  </div>
                </div>
                <RoleBadge bet={bet} userId={m.user_id} />
              </li>
            ))}
          </ul>
        </Card>

        {owner && (
          <Card>
            <CardHeader title="Danger zone" subtitle="Deleting the bet removes it for every member. You'll be asked to confirm." />
            <DeleteBetButton action={deleteBetAction.bind(null, bet.id)} betName={bet.name} members={members.length} />
          </Card>
        )}
      </aside>
    </div>
  );
}

/** Who the inspector is, or how to get one: the owner asks a member, who accepts (choosing whether to take part) or declines. */
function InspectorCard({ bet, user, members }: { bet: Bet; user: User; members: Member[] }) {
  const name = (id: string | null) => members.find((m) => m.user_id === id)?.name ?? "someone";
  const inspector = members.find((m) => m.user_id === bet.inspector_id);
  const header = (subtitle: string) => <CardHeader title="🕵️ Inspector" subtitle={subtitle} />;
  const what = "The inspector approves or rejects every check-in and runs the bet: rules, pauses, settings and deleting it.";

  if (inspector) {
    const me = inspector.user_id === user.id;
    return (
      <Card id="inspector">
        {header(what)}
        <div className="flex items-center gap-3">
          <UserAvatar name={inspector.name} id={inspector.user_id} size={40} />
          <div className="min-w-0 flex-1">
            <div className="truncate font-bold">{me ? "You" : inspector.name}</div>
            <div className="text-xs text-muted">
              Inspector since {formatDay(bet.inspector_since!)} · {isPlaying(inspector) ? "also taking part, so their own proof is reviewed by the others" : "not taking part, so not scored"}
            </div>
          </div>
          <Badge tone="accent">Owner</Badge>
        </div>
      </Card>
    );
  }

  const plays = (
    <fieldset className="space-y-2">
      <legend className="label">Will you take part too?</legend>
      <label className="flex items-start gap-3 text-sm">
        <input type="radio" name="plays" value="0" required className="mt-1 accent-[var(--accent)]" />
        <span><b>Just inspect.</b> <span className="text-muted">I&apos;m not scored and never pay into the pool.</span></span>
      </label>
      <label className="flex items-start gap-3 text-sm">
        <input type="radio" name="plays" value="1" required className="mt-1 accent-[var(--accent)]" />
        <span><b>Take part too.</b> <span className="text-muted">My check-ins count and I pay if I fail a week. The others review my proof.</span></span>
      </label>
    </fieldset>
  );

  if (bet.inspector_nominee) {
    if (bet.inspector_nominee === user.id) {
      return (
        <Card id="inspector">
          {header(`${name(bet.created_by)} asked you to be the inspector. ${what}`)}
          <ActionForm action={acceptInspectorAction.bind(null, bet.id)}>
            {plays}
            <div className="flex flex-wrap gap-2">
              <SubmitButton pendingText="Accepting…">Accept and become inspector</SubmitButton>
            </div>
          </ActionForm>
          <form action={declineInspectorAction.bind(null, bet.id)} className="mt-2">
            <SubmitButton variant="ghost" size="sm" pendingText="Declining…">Decline</SubmitButton>
          </form>
        </Card>
      );
    }
    return (
      <Card id="inspector">
        {header(what)}
        <Notice tone="warn">
          Waiting for <b>{name(bet.inspector_nominee)}</b> to accept being the inspector. Until then, members review each other&apos;s check-ins.
        </Notice>
        {bet.created_by === user.id && (
          <form action={cancelNominationAction.bind(null, bet.id)} className="mt-3">
            <SubmitButton variant="ghost" size="sm" pendingText="Withdrawing…">Withdraw the request</SubmitButton>
          </form>
        )}
      </Card>
    );
  }

  if (bet.created_by !== user.id) {
    return (
      <Card id="inspector">
        {header(what)}
        <p className="text-sm text-muted">No inspector yet, so members review each other&apos;s check-ins. {name(bet.created_by)} can appoint one.</p>
      </Card>
    );
  }

  const others = members.filter((m) => m.user_id !== user.id);
  return (
    <Card id="inspector">
      {header(`Optional. ${what} Once someone accepts, you become a normal member. There can only be one, and it can't be undone.`)}
      {others.length === 0 ? (
        <p className="text-sm text-muted">Invite your friends first, then pick one of them here. Or be the inspector yourself.</p>
      ) : (
        <ActionForm action={nominateInspectorAction.bind(null, bet.id)}>
          <label className="label" htmlFor="inspector-pick">Ask a member</label>
          <div className="flex flex-wrap gap-2">
            <select id="inspector-pick" name="user_id" required defaultValue="" className="input max-w-xs">
              <option value="" disabled>Choose a member…</option>
              {others.map((m) => (
                <option key={m.user_id} value={m.user_id}>{m.name}</option>
              ))}
            </select>
            <SubmitButton variant="secondary" pendingText="Asking…">Ask to be inspector</SubmitButton>
          </div>
          <p className="text-xs text-muted">They choose whether to take part when they accept.</p>
        </ActionForm>
      )}
      <details className="mt-4 border-t pt-3">
        <summary className="cursor-pointer text-sm font-bold">Or be the inspector yourself</summary>
        <ActionForm action={becomeInspectorAction.bind(null, bet.id)} className="mt-3">
          {plays}
          <SubmitButton variant="secondary" pendingText="Saving…">Become the inspector</SubmitButton>
        </ActionForm>
      </details>
    </Card>
  );
}

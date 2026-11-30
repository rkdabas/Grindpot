import { approveSettleAction, withdrawSettleAction } from "@/actions/pool";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Badge, Card, CardHeader, cx, Notice } from "@/components/ui";
import { UserAvatar } from "@/components/UserAvatar";
import { addDays, formatDay, formatRange, formatShort, todayIn, weekdayShort } from "@/domain/dates";
import { weekEnd, weekNumber } from "@/domain/periods";
import { isPlaying } from "@/domain/roles";
import { formatMoney } from "@/lib/format";
import { loadBetPage } from "@/server/access";
import { currentPool, listPoolSettlements, listSettleApprovals, poolWeeks, type PoolNow, type Settlement } from "@/server/pool";
import { currentWeek, isWeekFinalized, listMembers } from "@/server/repo";
import type { Bet, User } from "@/server/types";

export default async function PoolPage({ params }: { params: Promise<{ betId: string }> }) {
  const { user, bet } = await loadBetPage((await params).betId);
  const { today, from: weekStart } = currentWeek(bet);
  const money = (n: number) => formatMoney(n, bet.currency);
  const members = await listMembers(bet.id);
  const [pool, weeks, approvals, history, thisWeekScored] = await Promise.all([
    currentPool(bet, members),
    poolWeeks(bet),
    listSettleApprovals(bet.id),
    listPoolSettlements(bet.id),
    isWeekFinalized(bet, weekStart),
  ]);
  const approved = new Set(approvals.map((a) => a.user_id));
  const requestOpen = approvals.length > 0;
  const lastSettled = history[0];
  const settledDay = (s: Settlement) => todayIn(bet.timezone, new Date(s.settled_at));
  // The week that's still running, shown as "not scored yet" under the scored ones.
  const running = today >= bet.start_date && (!bet.end_date || weekStart <= bet.end_date) && !thisWeekScored ? weekStart : null;

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title="In the pool"
          subtitle={`Grows every time a week is scored: below ${bet.threshold_pct}% adds ${money(bet.penalty_amount)} under your name.${lastSettled ? ` Last settled ${formatShort(settledDay(lastSettled))}.` : ""}`}
        />
        <div className="flex items-end justify-between gap-3">
          <div className="text-4xl font-extrabold tabular-nums">{money(pool.total)}</div>
          {requestOpen && <Badge tone="warn">Settle: {approvals.length} of {members.length} approved</Badge>}
        </div>

        <ul className="mt-4 divide-y">
          {pool.shares.map((s) => (
            <li key={s.member.user_id} className="flex items-center gap-3 py-2.5 text-sm">
              <UserAvatar name={s.member.name} id={s.member.user_id} size={30} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">
                  {s.member.name}
                  {s.member.user_id === user.id && <span className="font-normal text-muted"> (you)</span>}
                </span>
                <span className="block text-xs text-muted">
                  {s.member.user_id === bet.inspector_id && !isPlaying(s.member)
                    ? "🕵️ Inspector · not taking part"
                    : s.failedWeeks
                      ? `${s.failedWeeks} failed week${s.failedWeeks === 1 ? "" : "s"}`
                      : "No failed weeks"}
                </span>
              </span>
              {requestOpen && (approved.has(s.member.user_id) ? <Badge tone="ok">Approved ✓</Badge> : <Badge>Waiting</Badge>)}
              <span className={cx("w-20 text-right text-base font-extrabold tabular-nums", s.amount > 0 ? "text-bad" : "text-muted")}>{money(s.amount)}</span>
            </li>
          ))}
        </ul>

        <div className="mt-3 border-t pt-4">
          <SettlePanel bet={bet} user={user} pool={pool} approvals={approvals} lastSettled={lastSettled} money={money} settledDay={settledDay} />
        </div>
      </Card>

      {(weeks.length > 0 || running) && (
        <Card>
          <CardHeader
            title="Week by week"
            subtitle={lastSettled ? `Since the last settlement on ${formatShort(settledDay(lastSettled))}.` : `Since the bet started on ${formatShort(bet.start_date)}.`}
          />
          <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <table className="w-full min-w-[440px] text-sm">
              <thead className="text-left text-xs text-muted">
                <tr>
                  <th className="pb-2 font-medium">Week</th>
                  <th className="pb-2 font-medium">Paid in by</th>
                  <th className="pb-2 text-right font-medium">Added</th>
                  <th className="pb-2 text-right font-medium">Pool</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {weeks.map((w) => (
                  <tr key={w.weekStart}>
                    <td className="py-2.5 whitespace-nowrap">
                      <span className="font-medium">Week {w.number}</span> <span className="text-muted">· {formatRange(w.weekStart, w.weekEnd)}</span>
                    </td>
                    <td className="py-2.5">
                      {w.payers.length === 0 ? (
                        <span className="text-muted">Everyone passed</span>
                      ) : (
                        <span className="flex flex-wrap gap-x-3 gap-y-1">
                          {w.payers.map((p) => (
                            <span key={p.user_id} className="inline-flex items-center gap-1.5">
                              <UserAvatar name={p.name} id={p.user_id} size={20} />
                              {p.name.split(" ")[0]} <span className="text-xs text-muted">{p.score_pct}%</span>
                            </span>
                          ))}
                        </span>
                      )}
                    </td>
                    <td className={cx("py-2.5 text-right tabular-nums", w.added > 0 ? "font-medium text-bad" : "text-muted")}>+{money(w.added)}</td>
                    <td className="py-2.5 text-right font-semibold tabular-nums">{money(w.total)}</td>
                  </tr>
                ))}
                {running && (
                  <tr className="text-muted">
                    <td className="py-2.5 whitespace-nowrap">
                      <span className="font-medium">Week {weekNumber(bet, running)}</span> · {formatRange(running, weekEnd(running, bet))}
                    </td>
                    <td className="py-2.5 text-xs" colSpan={3}>
                      In progress. Scored when {weekdayShort(weekEnd(running, bet))}, {formatShort(weekEnd(running, bet))} ends.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card>
        <CardHeader
          title="Settle history"
          subtitle={
            history.length
              ? `${money(history.reduce((s, h) => s + h.total, 0))} settled in total, over ${history.length} settlement${history.length === 1 ? "" : "s"}.`
              : undefined
          }
        />
        {history.length === 0 ? (
          <p className="text-sm text-muted">Nothing settled yet. When everyone approves a settle, the amounts are saved here and the pool goes back to {money(0)}.</p>
        ) : (
          <ul className="space-y-3">
            {history.map((s) => (
              <li key={s.id} className="clay-inset rounded-2xl px-4 py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="font-bold">Settled {formatDay(settledDay(s))}</span>
                  <span className="text-lg font-extrabold tabular-nums">{money(s.total)}</span>
                </div>
                <p className="text-xs text-muted">
                  {weekNumber(bet, s.first_week) === weekNumber(bet, s.last_week)
                    ? `Week ${weekNumber(bet, s.first_week)}`
                    : `Weeks ${weekNumber(bet, s.first_week)}–${weekNumber(bet, s.last_week)}`}{" "}
                  · {formatRange(s.first_week, weekEnd(s.last_week, bet))}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {s.shares.map((x) => (
                    <span key={x.user_id} className="inline-flex items-center gap-1.5 rounded-full border bg-surface py-0.5 pr-2.5 pl-0.5 text-sm">
                      <UserAvatar name={x.name} id={x.user_id} size={20} />
                      {x.name.split(" ")[0]}
                      <b className={cx("tabular-nums", x.amount > 0 ? "text-bad" : "text-muted")}>{money(x.amount)}</b>
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardHeader title="How the pool works" />
        <ol className="list-decimal space-y-1.5 pl-5 text-sm text-muted">
          <li>
            Weeks are 7 days counted from the start date ({weekdayShort(bet.start_date)} to {weekdayShort(addDays(bet.start_date, 6))}). Each is scored when it
            ends: done days ÷ active days. Paused days don&apos;t count.
          </li>
          <li>Below {bet.threshold_pct}%? {money(bet.penalty_amount)} goes into the pool under your name, automatically.</li>
          <li>The pool keeps growing week after week. It never resets on its own.</li>
          <li>
            Anyone can start a settle. When <b>every member</b> has approved, the pool goes back to {money(0)} and the amounts are saved in Settle history.
          </li>
          <li>If a new week adds money while a settle is waiting, the approvals reset, so everyone approves the new amount.</li>
          <li>Grindpot doesn&apos;t move real money. Use the pool however your group agreed.</li>
        </ol>
      </Card>
    </div>
  );
}

function SettlePanel({
  bet, user, pool, approvals, lastSettled, money, settledDay,
}: {
  bet: Bet;
  user: User;
  pool: PoolNow;
  approvals: { user_id: string; name: string }[];
  lastSettled: Settlement | undefined;
  money: (n: number) => string;
  settledDay: (s: Settlement) => string;
}) {
  const approve = approveSettleAction.bind(null, bet.id);
  const iApproved = approvals.some((a) => a.user_id === user.id);
  const waitingFor = pool.shares
    .filter((s) => !approvals.some((a) => a.user_id === s.member.user_id))
    .map((s) => (s.member.user_id === user.id ? "you" : s.member.name.split(" ")[0]));

  if (approvals.length === 0) {
    if (pool.total <= 0) {
      return (
        <p className="text-sm text-muted">
          Nothing to settle yet.
          {lastSettled && <> Last settle: {money(lastSettled.total)} on {formatShort(settledDay(lastSettled))}.</>}
        </p>
      );
    }
    return (
      <ActionForm action={approve}>
        <p className="text-sm text-muted">
          Settling resets the pool to {money(0)} and saves these amounts in history.
          {pool.shares.length > 1 && ` All ${pool.shares.length} members have to approve, starting with you.`}
        </p>
        <SubmitButton pendingText="Settling…">Settle {money(pool.total)}</SubmitButton>
      </ActionForm>
    );
  }

  if (iApproved) {
    return (
      <div className="space-y-3">
        <Notice tone="warn">
          <b>Awaiting approval from {joinNames(waitingFor)}.</b> You approved settling {money(pool.total)}. The pool resets once everyone approves.
        </Notice>
        <form action={withdrawSettleAction.bind(null, bet.id)}>
          <SubmitButton variant="ghost" size="sm" pendingText="Taking back…">Take back my approval</SubmitButton>
        </form>
      </div>
    );
  }
  return (
    <ActionForm action={approve}>
      <Notice tone="warn">
        <b>{approvals[0].name.split(" ")[0]} wants to settle {money(pool.total)}.</b> {approvals.length} of {pool.shares.length} approved.
        {waitingFor.length === 1 ? ` You're the last one: approving resets the pool to ${money(0)}.` : ` Still waiting for ${joinNames(waitingFor)}.`}
      </Notice>
      <SubmitButton pendingText="Approving…">Approve settle</SubmitButton>
    </ActionForm>
  );
}

const joinNames = (names: string[]) => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

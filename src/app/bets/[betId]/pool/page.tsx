import { markPaid } from "@/actions/misc";
import { SubmitButton } from "@/components/forms";
import { Badge, Card, CardHeader, cx, EmptyState, Notice, Stat } from "@/components/ui";
import { UserAvatar } from "@/components/UserAvatar";
import { addDays, formatMonth, formatRange, formatShort, weekdayShort, type Month } from "@/domain/dates";
import { formatMoney } from "@/lib/format";
import { loadBetPage } from "@/server/access";
import { contributions, monthPenalties, openMonth, poolLedger } from "@/server/pool";
import { betToday, listMembers, listMonthResults, listSettlements, listTransfers } from "@/server/repo";

const RULE_LABEL: Record<string, string> = {
  none: "Nobody failed a week. No money moved.",
  clean_sheet: "Split equally between members with no failed week.",
  top_score: "Nobody had a clean sheet, so the best monthly score took the pool.",
};

export default async function PoolPage({ params }: { params: Promise<{ betId: string }> }) {
  const { user, bet } = await loadBetPage((await params).betId);
  const today = betToday(bet);
  const money = (n: number) => formatMoney(n, bet.currency);
  const members = await listMembers(bet.id);

  // ---- open month: starts at 0, grows each time a week is scored ----
  const month = openMonth(bet, today);
  const settledMonths = await listSettlements(bet.id);
  const isOpen = !settledMonths.some((s) => s.month === month);
  const penalties = await monthPenalties(bet, month);
  const ledger = await poolLedger(bet, month);
  const pool = ledger.filter((w) => w.scored).at(-1)?.total ?? 0;
  const weeksLeft = ledger.filter((w) => !w.scored).length;
  const settlesAfter = ledger.at(-1)?.weekEnd;
  const cleanSoFar = members.filter(
    (m) => penalties.some((p) => p.user_id === m.user_id && p.score_pct !== null) && !penalties.some((p) => p.user_id === m.user_id && !p.passed),
  );
  const contrib = await contributions(bet, members, month);
  const allTimePaidIn = contrib.reduce((s, c) => s + c.allTime, 0);

  // ---- history ----
  const results = await listMonthResults(bet.id);
  const transfers = await listTransfers(bet.id);
  const allTime = new Map<string, number>();
  for (const r of results) allTime.set(r.user_id, (allTime.get(r.user_id) ?? 0) + r.net);
  const myPending = transfers.filter((t) => t.status === "pending" && (t.from_user === user.id || t.to_user === user.id));

  return (
    <div className="space-y-5">
      <Notice tone="neutral">Amounts are play money for now. Grindpot doesn&apos;t move real money. Settle up however your group likes, then mark it paid here.</Notice>

      {isOpen && (
        <Card>
          <CardHeader
            title={`${formatMonth(month)} pool`}
            subtitle={
              weeksLeft && settlesAfter
                ? `Starts at ${money(0)} and grows automatically when each week is scored. Pays out when ${weekdayShort(settlesAfter)}, ${formatShort(settlesAfter)} ends (${weeksLeft} week${weeksLeft === 1 ? "" : "s"} to go).`
                : "Settling now…"
            }
          />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Stat label="In the pool" value={money(pool)} />
            <Stat label="Clean sheet so far" value={cleanSoFar.length} hint={cleanSoFar.map((m) => m.name.split(" ")[0]).join(", ") || "nobody yet"} />
            <Stat label="If it ended now" value={cleanSoFar.length ? `${money(Math.floor(pool / cleanSoFar.length))} each` : "–"} hint="to clean-sheet members" />
          </div>

          <div className="-mx-4 mt-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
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
                <tr className="text-muted">
                  <td className="py-2.5">Start of {formatMonth(month).split(" ")[0]}</td>
                  <td className="py-2.5">–</td>
                  <td className="py-2.5 text-right tabular-nums">–</td>
                  <td className="py-2.5 text-right tabular-nums">{money(0)}</td>
                </tr>
                {ledger.map((w) => (
                  <tr key={w.weekStart} className={cx(!w.scored && "text-muted")}>
                    <td className="py-2.5 whitespace-nowrap">
                      <span className="font-medium">Week {w.number}</span>{" "}
                      <span className="text-muted">· {formatRange(w.weekStart, w.weekEnd)}</span>
                    </td>
                    <td className="py-2.5">
                      {!w.scored ? (
                        <span className="text-xs">
                          {w.weekStart > today ? "Not started" : `Scored when ${weekdayShort(w.weekEnd)}, ${formatShort(w.weekEnd)} ends`}
                        </span>
                      ) : w.payers.length === 0 ? (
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
                    <td className={cx("py-2.5 text-right tabular-nums", w.scored && w.added > 0 && "font-medium text-bad")}>
                      {w.scored ? `+${money(w.added)}` : "–"}
                    </td>
                    <td className="py-2.5 text-right font-semibold tabular-nums">{w.scored ? money(w.total) : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card>
        <CardHeader
          title="Contributions"
          subtitle={`What each member has paid into the pool. ${money(allTimePaidIn)} in total since ${formatShort(bet.start_date)}.`}
        />
        <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <table className="w-full min-w-[440px] text-sm">
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="pb-2 font-medium">Member</th>
                <th className="pb-2 text-right font-medium">Weeks failed</th>
                {isOpen && <th className="pb-2 text-right font-medium">{formatMonth(month).split(" ")[0]}</th>}
                <th className="pb-2 text-right font-medium">Total so far</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {contrib.map((c) => (
                <tr key={c.member.user_id}>
                  <td className="py-2.5">
                    <span className="flex items-center gap-2">
                      <UserAvatar name={c.member.name} id={c.member.user_id} size={26} />
                      <span className="truncate">
                        {c.member.name}
                        {c.member.user_id === user.id && <span className="text-muted"> (you)</span>}
                      </span>
                    </span>
                  </td>
                  <td className="py-2.5 text-right tabular-nums">{c.failedWeeks}/{c.scoredWeeks}</td>
                  {isOpen && <td className={cx("py-2.5 text-right tabular-nums", c.thisMonth > 0 ? "text-bad" : "text-muted")}>{money(c.thisMonth)}</td>}
                  <td className={cx("py-2.5 text-right font-semibold tabular-nums", c.allTime > 0 ? "text-bad" : "text-muted")}>{money(c.allTime)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {myPending.length > 0 && (
        <Card>
          <CardHeader title="Your open payments" />
          <TransferList transfers={myPending} me={user.id} betId={bet.id} money={money} />
        </Card>
      )}

      <Card>
        <CardHeader title="How the payout works" />
        <ol className="list-decimal space-y-1.5 pl-5 text-sm text-muted">
          <li>
            Weeks are 7 days counted from the start date ({weekdayShort(bet.start_date)} to {weekdayShort(addDays(bet.start_date, 6))}). Each one is scored as soon
            as it ends: done days ÷ active days. Paused days don&apos;t count.
          </li>
          <li>
            Below {bet.threshold_pct}%? {money(bet.penalty_amount)} goes into the pool automatically. The pool starts each month at {money(0)}, and a week
            belongs to the month it starts in.
          </li>
          <li>When the last week that started in the month is scored, the pool is split equally between members with <b>no failed week</b> that month.</li>
          <li>If everyone failed at least once, the member(s) with the best monthly score take it.</li>
          <li>Balances become a short list of who pays whom. Mark each one paid when it&apos;s done.</li>
        </ol>
      </Card>

      {settledMonths.length === 0 ? (
        <EmptyState title="No settled months yet">The first settlement appears here after the last week of the month is scored.</EmptyState>
      ) : (
        <>
          {allTime.size > 0 && (
            <Card>
              <CardHeader title="All-time balance" subtitle="Sum of every settled month" />
              <div className="flex flex-wrap gap-2">
                {[...allTime.entries()]
                  .sort((a, b) => b[1] - a[1])
                  .map(([id, net]) => {
                    const name = members.find((m) => m.user_id === id)?.name ?? "Former member";
                    return (
                      <span key={id} className="inline-flex items-center gap-2 rounded-full border py-1 pr-3 pl-1 text-sm">
                        <UserAvatar name={name} id={id} size={22} />
                        {name}
                        <b className={cx("tabular-nums", net > 0 ? "text-ok" : net < 0 ? "text-bad" : "text-muted")}>
                          {net > 0 ? "+" : ""}
                          {money(net)}
                        </b>
                      </span>
                    );
                  })}
              </div>
            </Card>
          )}
          {settledMonths.map((s) => (
            <SettledMonth
              key={s.month}
              month={s.month}
              pool={s.pool_total}
              rule={s.rule}
              rows={results.filter((r) => r.month === s.month)}
              transfers={transfers.filter((t) => t.month === s.month)}
              me={user.id}
              betId={bet.id}
              money={money}
            />
          ))}
        </>
      )}
    </div>
  );
}

type TransferRow = Awaited<ReturnType<typeof listTransfers>>[number];

function TransferList({ transfers, me, betId, money }: { transfers: TransferRow[]; me: string; betId: string; money: (n: number) => string }) {
  return (
    <ul className="divide-y">
      {transfers.map((t) => (
        <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5 text-sm">
          <span className="flex min-w-0 flex-1 items-center gap-2">
            <UserAvatar name={t.from_name} id={t.from_user} size={24} />
            <span className="truncate">
              <b>{t.from_user === me ? "You" : t.from_name}</b> pay{t.from_user === me ? "" : "s"}{" "}
              <b>{t.to_user === me ? "you" : t.to_name}</b>
            </span>
          </span>
          <span className="font-semibold tabular-nums">{money(t.amount)}</span>
          {t.status === "paid" ? (
            <Badge tone="ok">Paid ✓</Badge>
          ) : t.from_user === me || t.to_user === me ? (
            <form action={markPaid.bind(null, betId, t.id)}>
              <SubmitButton size="sm" variant="secondary" pendingText="…">Mark paid</SubmitButton>
            </form>
          ) : (
            <Badge tone="warn">Pending</Badge>
          )}
        </li>
      ))}
    </ul>
  );
}

function SettledMonth({
  month, pool, rule, rows, transfers, me, betId, money,
}: {
  month: Month;
  pool: number;
  rule: string;
  rows: Awaited<ReturnType<typeof listMonthResults>>;
  transfers: TransferRow[];
  me: string;
  betId: string;
  money: (n: number) => string;
}) {
  return (
    <Card>
      <CardHeader title={`${formatMonth(month)} · settled`} subtitle={RULE_LABEL[rule]} action={<Badge tone={pool ? "accent" : "ok"}>Pool {money(pool)}</Badge>} />
      <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <table className="w-full min-w-[440px] text-sm">
          <thead className="text-left text-xs text-muted">
            <tr>
              <th className="pb-2 font-medium">Member</th>
              <th className="pb-2 text-right font-medium">Score</th>
              <th className="pb-2 text-right font-medium">Paid in</th>
              <th className="pb-2 text-right font-medium">Payout</th>
              <th className="pb-2 text-right font-medium">Net</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r) => (
              <tr key={r.user_id}>
                <td className="py-2.5">
                  <span className="flex items-center gap-2">
                    <UserAvatar name={r.name} id={r.user_id} size={24} />
                    {r.name}
                  </span>
                </td>
                <td className="py-2.5 text-right tabular-nums">{r.score_pct === null ? "–" : `${r.score_pct}%`}</td>
                <td className="py-2.5 text-right tabular-nums">{money(r.penalties)}</td>
                <td className="py-2.5 text-right tabular-nums">{money(r.payout)}</td>
                <td className={cx("py-2.5 text-right font-semibold tabular-nums", r.net > 0 ? "text-ok" : r.net < 0 ? "text-bad" : "text-muted")}>
                  {r.net > 0 ? "+" : ""}
                  {money(r.net)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {transfers.length > 0 && (
        <div className="mt-4 border-t pt-3">
          <p className="mb-1 text-xs font-medium tracking-wide text-muted uppercase">Who pays whom</p>
          <TransferList transfers={transfers} me={me} betId={betId} money={money} />
        </div>
      )}
    </Card>
  );
}

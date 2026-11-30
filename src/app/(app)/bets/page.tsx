import Link from "next/link";
import { after } from "next/server";
import { findBetByCode } from "@/actions/bets";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Badge, btn, Card, DayDot, EmptyState, Notice } from "@/components/ui";
import { UserAvatar } from "@/components/UserAvatar";
import { addDays, weekdayLetter } from "@/domain/dates";
import { weekNumber } from "@/domain/periods";
import { playedSince } from "@/domain/roles";
import { formatMoney } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { catchUpJobsForBet } from "@/server/jobs";
import { poolTotal, settleRequests } from "@/server/pool";
import { currentWeek, listCheckIns, listMembers, listMyBets } from "@/server/repo";
import { weekBoard } from "@/server/timeline";

export const metadata = { title: "Your bets" };

/** Every bet you're in, with this week's progress, plus joining by invite code. */
export default async function BetsPage({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const user = await requireUser();
  const deleted = (await searchParams).deleted?.slice(0, 80);

  // Only the bets this user is a member of (created or joined).
  const bets = await listMyBets(user.id);
  after(() => Promise.all(bets.map((b) => catchUpJobsForBet(b.id))));

  const [cards, settles] = await Promise.all([
    Promise.all(
      bets.map(async (bet) => {
        const { today, from } = currentWeek(bet);
        const members = await listMembers(bet.id);
        const inspector = bet.inspector_id === user.id;
        const [board, pool, recent] = await Promise.all([
          weekBoard(bet, members.filter((m) => playedSince(m, from)), from, today),
          poolTotal(bet.id),
          inspector ? listCheckIns(bet, addDays(today, -6), today, user.id) : Promise.resolve([]),
        ]);
        // Missing when you're the inspector and not taking part: you're not on the board.
        const me = board.find((r) => r.member.user_id === user.id);
        const todayStatus = me?.days.find((d) => d.day === today)?.status;
        const toReview = recent.filter((c) => c.review === "awaiting" && c.reviewers.includes(user.id) && c.my_vote === null).length;
        return { bet, today, members, me, pool, todayStatus, inspector, toReview, week: weekNumber(bet, from) };
      }),
    ),
    settleRequests(bets.map((b) => b.id), user.id),
  ]);

  return (
    <div className="space-y-8">
      {deleted && <Notice tone="neutral">🗑️ &ldquo;{deleted}&rdquo; was deleted.</Notice>}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">Your bets</h1>
          <p className="text-muted">{bets.length ? `You're in ${bets.length} bet${bets.length === 1 ? "" : "s"}.` : "Start a bet with your friends, or join one."}</p>
        </div>
        <Link href="/bets/new" className={btn("primary")}>+ Create bet</Link>
      </div>

      {cards.length === 0 ? (
        <EmptyState title="No bets yet" action={<Link href="/bets/new" className={btn("primary")}>Create your first bet</Link>}>
          Pick a daily goal, invite friends with a code, and post proof every day. Fall below the weekly mark and you pay into the pool.
        </EmptyState>
      ) : (
        <section>
        <div className="grid gap-5 md:grid-cols-2">
          {cards.map(({ bet, today, members, me, pool, todayStatus, inspector, toReview, week }) => (
            <Link key={bet.id} href={`/bets/${bet.id}`} prefetch className="group">
              <Card className="h-full transition duration-200 group-hover:-translate-y-1">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate text-lg font-extrabold">{bet.name}</h2>
                    <p className="line-clamp-1 text-sm text-muted">{bet.goal}</p>
                  </div>
                  {inspector && !me ? (
                    <Badge tone={toReview ? "warn" : "accent"}>{toReview ? `🕵️ ${toReview} to review` : "🕵️ Inspector"}</Badge>
                  ) : today < bet.start_date ? (
                    <Badge>Starts soon</Badge>
                  ) : bet.end_date && today > bet.end_date ? (
                    <Badge>Ended</Badge>
                  ) : todayStatus === "done" ? (
                    <Badge tone="ok">Completed today ✓</Badge>
                  ) : todayStatus === "pending" ? (
                    <Badge tone="warn">Awaiting approval</Badge>
                  ) : todayStatus === "paused" ? (
                    <Badge tone="pause">Paused today</Badge>
                  ) : todayStatus === "rejected" ? (
                    <Badge tone="bad">Proof rejected</Badge>
                  ) : (
                    <Badge tone="warn">Check in today</Badge>
                  )}
                </div>
                {me ? (
                  <div className="mt-4 flex gap-1.5">
                    {me.days.map((d) => (
                      <DayDot key={d.day} status={d.status} label={weekdayLetter(d.day)} />
                    ))}
                  </div>
                ) : (
                  <p className="mt-4 text-sm text-muted">You&apos;re the inspector: you review everyone&apos;s proof and aren&apos;t scored.</p>
                )}
                <div className="mt-4 flex items-center justify-between text-sm">
                  <div className="flex -space-x-2">
                    {members.slice(0, 5).map((m) => (
                      <span key={m.user_id} className="rounded-full ring-2 ring-surface">
                        <UserAvatar name={m.name} id={m.user_id} size={26} />
                      </span>
                    ))}
                  </div>
                  <div className="text-right text-muted">
                    {me ? (
                      <>
                        <span className="font-medium text-fg">{me.pct === null ? "–" : `${me.pct}%`}</span> in week {week}
                        {me.rank && <> · #{me.rank}</>} ·{" "}
                      </>
                    ) : (
                      <>Week {week} · </>
                    )}
                    pool <span className="font-medium text-fg">{formatMoney(pool, bet.currency)}</span>
                  </div>
                </div>
                {settles.get(bet.id) && (
                  <p className="mt-3 text-xs font-bold text-warn">
                    🤝 Settle requested · {settles.get(bet.id)!.approved} of {members.length} approved
                    {settles.get(bet.id)!.mine ? "" : " · needs your approval"}
                  </p>
                )}
              </Card>
            </Link>
          ))}
        </div>
        </section>
      )}

      <Card className="max-w-md">
        <h2 className="font-extrabold">Got an invite code?</h2>
        <ActionForm action={findBetByCode} className="mt-3">
          <div className="flex gap-2">
            <input name="code" required placeholder="e.g. K7Q2XM" maxLength={12} className="input uppercase tracking-widest placeholder:normal-case placeholder:tracking-normal" />
            <SubmitButton variant="secondary">Join</SubmitButton>
          </div>
        </ActionForm>
      </Card>
    </div>
  );
}

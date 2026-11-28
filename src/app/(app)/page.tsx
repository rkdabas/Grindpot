import Link from "next/link";
import { after } from "next/server";
import { findBetByCode } from "@/actions/bets";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Badge, btn, Card, DayDot, EmptyState, Notice } from "@/components/ui";
import { UserAvatar } from "@/components/UserAvatar";
import { formatMonth, weekdayLetter } from "@/domain/dates";
import { weekNumber } from "@/domain/periods";
import { formatMoney } from "@/lib/format";
import { getCurrentUser } from "@/server/auth";
import { catchUpJobsForBet } from "@/server/jobs";
import { openMonth, poolLedger } from "@/server/pool";
import { currentWeek, listMembers, listMyBets } from "@/server/repo";
import { weekBoard } from "@/server/timeline";

export default async function Home({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const user = await getCurrentUser();
  if (!user) return <Landing />;
  const deleted = (await searchParams).deleted?.slice(0, 80);

  // Only the bets this user is a member of (created or joined).
  const bets = await listMyBets(user.id);
  after(() => Promise.all(bets.map((b) => catchUpJobsForBet(b.id))));

  const cards = await Promise.all(
    bets.map(async (bet) => {
      const { today, from } = currentWeek(bet);
      const month = openMonth(bet, today);
      const members = await listMembers(bet.id);
      const [board, ledger] = await Promise.all([weekBoard(bet, members, from, today), poolLedger(bet, month)]);
      const me = board.find((r) => r.member.user_id === user.id)!;
      const pool = ledger.filter((w) => w.scored).at(-1)?.total ?? 0;
      const todayStatus = me.days.find((d) => d.day === today)?.status;
      return { bet, today, members, me, month, pool, todayStatus, week: weekNumber(bet, from) };
    }),
  );

  return (
    <div className="space-y-8">
      {deleted && <Notice tone="neutral">🗑️ &ldquo;{deleted}&rdquo; was deleted.</Notice>}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">Hey {user.name.split(" ")[0]} 👋</h1>
          <p className="text-muted">
            {cards.filter((c) => c.todayStatus === "today").length
              ? "You still have check-ins to post today."
              : bets.length
                ? "You're all caught up for today."
                : "Start a bet with your friends, or join one."}
          </p>
        </div>
        <Link href="/bets/new" className={btn("primary")}>+ New bet</Link>
      </div>

      {cards.length === 0 ? (
        <EmptyState title="No bets yet" action={<Link href="/bets/new" className={btn("primary")}>Create your first bet</Link>}>
          Pick a daily goal, invite friends with a code, and post proof every day. Fall below the weekly mark and you pay into the pool.
        </EmptyState>
      ) : (
        <section>
        <h2 className="mb-3 text-sm font-bold text-muted">Your bets · {cards.length}</h2>
        <div className="grid gap-5 md:grid-cols-2">
          {cards.map(({ bet, today, members, me, month, pool, todayStatus, week }) => (
            <Link key={bet.id} href={`/bets/${bet.id}`} prefetch className="group">
              <Card className="h-full transition duration-200 group-hover:-translate-y-1">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate text-lg font-extrabold">{bet.name}</h2>
                    <p className="line-clamp-1 text-sm text-muted">{bet.goal}</p>
                  </div>
                  {today < bet.start_date ? (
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
                <div className="mt-4 flex gap-1.5">
                  {me.days.map((d) => (
                    <DayDot key={d.day} status={d.status} label={weekdayLetter(d.day)} />
                  ))}
                </div>
                <div className="mt-4 flex items-center justify-between text-sm">
                  <div className="flex -space-x-2">
                    {members.slice(0, 5).map((m) => (
                      <span key={m.user_id} className="rounded-full ring-2 ring-surface">
                        <UserAvatar name={m.name} id={m.user_id} size={26} />
                      </span>
                    ))}
                  </div>
                  <div className="text-right text-muted">
                    <span className="font-medium text-fg">{me.pct === null ? "–" : `${me.pct}%`}</span> in week {week}
                    {me.rank && <> · #{me.rank}</>} · {formatMonth(month).split(" ")[0]} pool{" "}
                    <span className="font-medium text-fg">{formatMoney(pool, bet.currency)}</span>
                  </div>
                </div>
              </Card>
            </Link>
          ))}
        </div>
        </section>
      )}

      <Card className="max-w-md">
        <h2 className="font-semibold">Got an invite code?</h2>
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

function Landing() {
  const features = [
    { icon: "🤝", title: "Bet on each other", text: "Create a bet, share the invite code, and everyone commits to the same daily goal or their own." },
    { icon: "📸", title: "Live proof", text: "Snap today's proof with the in-app camera, stamped with the date and time. It's completed once every friend approves it." },
    { icon: "🏆", title: "Weekly leaderboard", text: "Every 7 days from the start date, scores are tallied and charted. Fall below the pass mark and you pay into the pool." },
    { icon: "💸", title: "Monthly settle-up", text: "At month end the pool goes to those with a clean record, with a clear list of who pays whom." },
    { icon: "📜", title: "House rules", text: "Whoever creates the bet writes the rules and can pause it for everyone, for a festival or a group trip." },
    { icon: "🔔", title: "Reminders", text: "In-app notifications for everything, plus one email a day if you haven't checked in yet." },
  ];
  return (
    <div className="space-y-14 py-4 sm:py-10">
      <section className="mx-auto max-w-2xl text-center">
        <Badge tone="accent">Accountability, with stakes</Badge>
        <h1 className="mt-4 text-4xl font-black tracking-tight text-balance sm:text-6xl">
          Bet on your friends.
          <br />
          Show up every day.
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-lg text-muted text-balance">
          Make a daily goal with friends, post proof every day, and whoever slacks off pays the pool.
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <Link href="/signup" className={btn("primary", "lg")}>Start a bet</Link>
          <Link href="/login" className={btn("secondary", "lg")}>Log in</Link>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {features.map((f) => (
          <Card key={f.title}>
            <div className="candy inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-2xl" aria-hidden>{f.icon}</div>
            <h3 className="mt-3 font-extrabold">{f.title}</h3>
            <p className="mt-1 text-sm text-muted">{f.text}</p>
          </Card>
        ))}
      </section>

      <section className="mx-auto max-w-3xl">
        <h2 className="text-center text-2xl font-extrabold">How a month plays out</h2>
        <ol className="mt-6 grid gap-3 sm:grid-cols-4">
          {[
            ["Daily", "Post proof of the day"],
            ["Every 7 days", "Week is scored and ranked"],
            ["Below the mark", "Penalty goes into the pool"],
            ["Month end", "Pool is split, payments listed"],
          ].map(([when, what], i) => (
            <li key={when} className="clay rounded-[24px] p-4">
              <div className="text-xs font-extrabold text-accent">Step {i + 1}</div>
              <div className="mt-1 font-extrabold">{when}</div>
              <div className="text-sm text-muted">{what}</div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

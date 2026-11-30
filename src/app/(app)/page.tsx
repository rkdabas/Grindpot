import Link from "next/link";
import { after } from "next/server";
import { Badge, btn, Card, CardHeader, EmptyState, Notice } from "@/components/ui";
import { addDays, formatShort } from "@/domain/dates";
import { timeAgo } from "@/lib/format";
import { getCurrentUser } from "@/server/auth";
import { now } from "@/server/clock";
import { catchUpJobsForBet } from "@/server/jobs";
import { settleRequests } from "@/server/pool";
import { playsOn } from "@/domain/roles";
import { listNotifications } from "@/server/notify";
import { betToday, getPausedDay, listCheckIns, listMyBets } from "@/server/repo";

type TodayState = "todo" | "awaiting" | "done" | "rejected" | "paused" | "not_started" | "ended" | "inspecting";

const STATE_BADGE: Record<TodayState, { tone: "ok" | "warn" | "bad" | "pause" | "neutral" | "accent"; label: string }> = {
  todo: { tone: "warn", label: "Check in today" },
  awaiting: { tone: "warn", label: "Awaiting approval" },
  done: { tone: "ok", label: "Completed ✓" },
  rejected: { tone: "bad", label: "Proof rejected" },
  paused: { tone: "pause", label: "Paused today" },
  not_started: { tone: "neutral", label: "Starts soon" },
  ended: { tone: "neutral", label: "Ended" },
  inspecting: { tone: "accent", label: "🕵️ Inspector" },
};

/** Home: what needs doing today across all your bets, what's waiting for your approval, and the latest activity. */
export default async function Home({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const user = await getCurrentUser();
  if (!user) return <Landing />;
  const deleted = (await searchParams).deleted?.slice(0, 80);

  const bets = await listMyBets(user.id);
  after(() => Promise.all(bets.map((b) => catchUpJobsForBet(b.id))));

  const [rows, activity, settles] = await Promise.all([
    Promise.all(
      bets.map(async (bet) => {
        const today = betToday(bet);
        const [paused, recent] = await Promise.all([getPausedDay(bet.id, today), listCheckIns(bet, addDays(today, -6), today, user.id)]);
        const mine = recent.find((c) => c.user_id === user.id && c.day === today);
        const state: TodayState =
          !playsOn({ user_id: user.id, joined_on: bet.joined_on, active_until: bet.active_until }, today) && bet.inspector_id === user.id ? "inspecting"
          : today < bet.start_date ? "not_started"
          : bet.end_date && today > bet.end_date ? "ended"
          : paused ? "paused"
          : !mine ? "todo"
          : mine.review === "rejected" ? "rejected"
          : mine.review === "awaiting" ? "awaiting"
          : "done";
        const toReview = recent.filter((c) => c.review === "awaiting" && c.reviewers.includes(user.id) && c.my_vote === null);
        return { bet, state, toReview };
      }),
    ),
    listNotifications(user.id, 6),
    settleRequests(bets.map((b) => b.id), user.id),
  ]);
  const todo = rows.filter((r) => r.state === "todo" || r.state === "rejected").length;
  const reviews = rows.flatMap((r) => r.toReview.map((c) => ({ ...c, bet: r.bet })));
  // Settle requests this user hasn't approved yet, and requests to be a bet's inspector.
  const settleAsks = bets.filter((b) => settles.get(b.id) && !settles.get(b.id)!.mine);
  const inspectorAsks = bets.filter((b) => b.inspector_nominee === user.id && !b.inspector_id);
  const waiting = reviews.length + settleAsks.length + inspectorAsks.length;
  const ts = now().getTime();

  return (
    <div className="space-y-6">
      {deleted && <Notice tone="neutral">🗑️ &ldquo;{deleted}&rdquo; was deleted.</Notice>}
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">Hey {user.name.split(" ")[0]} 👋</h1>
        <p className="text-muted">
          {bets.length === 0
            ? "Start a bet with your friends, or join one with an invite code."
            : todo
              ? `${todo} check-in${todo === 1 ? "" : "s"} left for today.`
              : "You're all caught up for today."}
        </p>
      </div>

      {bets.length === 0 ? (
        <EmptyState
          title="No bets yet"
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Link href="/bets/new" className={btn("primary")}>Create a bet</Link>
              <Link href="/bets" className={btn("secondary")}>Join with a code</Link>
            </div>
          }
        >
          Pick a daily goal, invite friends, and post proof every day. Fall below the weekly mark and you pay into the pool.
        </EmptyState>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0 space-y-5">
            <Card>
              <CardHeader title="Today" action={<Link href="/bets" className={btn("ghost", "sm")}>All bets →</Link>} />
              <ul className="space-y-2">
                {rows.map(({ bet, state }) => (
                  <li key={bet.id}>
                    <Link href={`/bets/${bet.id}`} prefetch className="clay-inset flex items-center justify-between gap-3 rounded-2xl px-4 py-3 transition hover:brightness-[0.98]">
                      <span className="min-w-0">
                        <span className="block truncate font-bold">{bet.name}</span>
                        <span className="block truncate text-xs text-muted">{bet.goal}</span>
                      </span>
                      <Badge tone={STATE_BADGE[state].tone}>{STATE_BADGE[state].label}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>

            <Card>
              <CardHeader
                title="Waiting for your approval"
                subtitle={waiting ? "Check-ins turn green, and pools settle, once everyone approves." : undefined}
                action={waiting > 0 ? <Badge tone="warn">{waiting}</Badge> : undefined}
              />
              {waiting === 0 ? (
                <p className="text-sm text-muted">Nothing to review right now.</p>
              ) : (
                <ul className="divide-y">
                  {inspectorAsks.map((b) => (
                    <li key={`inspector-${b.id}`} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <span className="min-w-0 truncate">
                        🕵️ <b>Be the inspector?</b> <span className="text-muted">· {b.name}</span>
                      </span>
                      <Link href={`/bets/${b.id}/settings#inspector`} className={btn("secondary", "sm")}>Review</Link>
                    </li>
                  ))}
                  {settleAsks.map((b) => (
                    <li key={`settle-${b.id}`} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <span className="min-w-0 truncate">
                        🤝 <b>Settle the pool</b> <span className="text-muted">· {b.name} · {settles.get(b.id)!.approved} approved</span>
                      </span>
                      <Link href={`/bets/${b.id}/pool`} className={btn("secondary", "sm")}>Review</Link>
                    </li>
                  ))}
                  {reviews.slice(0, 8).map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <span className="min-w-0 truncate">
                        <b>{c.user_name}</b> <span className="text-muted">· {c.bet.name} · {formatShort(c.day)}</span>
                      </span>
                      <Link href={`/bets/${c.bet.id}#feed`} className={btn("secondary", "sm")}>Review</Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <Card>
            <CardHeader title="Recent activity" action={<Link href="/activity" className={btn("ghost", "sm")}>See all →</Link>} />
            {activity.length === 0 ? (
              <p className="text-sm text-muted">No activity yet.</p>
            ) : (
              <ul className="space-y-3">
                {activity.map((n) => (
                  <li key={n.id} className="text-sm">
                    {/* No prefetch: opening a notification marks it read, so prefetching would mark it read unseen. */}
                    <Link href={`/notifications/open/${n.id}`} prefetch={false} className="block rounded-xl transition hover:text-accent">
                      <span className={n.read_at ? "font-semibold" : "font-extrabold"}>{n.title}</span>
                      <span className="block truncate text-xs text-muted">{n.body} · {timeAgo(n.created_at, ts)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}

function Landing() {
  const features = [
    { icon: "🤝", title: "Bet on each other", text: "Create a bet, share the invite code, and everyone commits to the same daily goal or their own." },
    { icon: "📸", title: "Live proof", text: "Snap today's proof with the in-app camera, stamped with the date and time. It's completed once every friend approves it." },
    { icon: "🏆", title: "Weekly leaderboard", text: "Every 7 days from the start date, scores are tallied and charted. Fall below the pass mark and you pay into the pool." },
    { icon: "💸", title: "Settle together", text: "The pool keeps a running tally of who paid in. When everyone approves, it's settled, reset to zero and saved in history." },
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
        <h2 className="text-center text-2xl font-extrabold">How it plays out</h2>
        <ol className="mt-6 grid gap-3 sm:grid-cols-4">
          {[
            ["Daily", "Post proof of the day"],
            ["Every 7 days", "Week is scored and ranked"],
            ["Below the mark", "Penalty goes into the pool"],
            ["Everyone agrees", "Pool is settled and reset to zero"],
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

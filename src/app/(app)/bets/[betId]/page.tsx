import Link from "next/link";
import { postCheckIn, undoCheckIn, voteOnCheckIn } from "@/actions/checkins";
import { CheckInForm } from "@/components/CheckInForm";
import { SubmitButton } from "@/components/forms";
import { WeekBoard } from "@/components/WeekBoard";
import { Badge, btn, Card, CardHeader, EmptyState, Legend, Notice, Stat, TextLink } from "@/components/ui";
import { RoleBadge } from "@/components/RoleBadge";
import { UserAvatar } from "@/components/UserAvatar";
import { addDays, formatDay, formatRange, formatShort, weekdayShort } from "@/domain/dates";
import { weekEnd, weekNumber, weekStartOf } from "@/domain/periods";
import { formatMoney, timeAgo } from "@/lib/format";
import { isOwner, loadBetPage } from "@/server/access";
import { isPlaying, playedSince, playsOn } from "@/domain/roles";
import { now } from "@/server/clock";
import { listSettleApprovals, poolWeeks } from "@/server/pool";
import { currentWeek, getCheckInFor, getPausedDay, listCheckIns, listFinalizedWeeks, listMembers, listRules } from "@/server/repo";
import { PROOF_RETENTION_DAYS } from "@/server/storage";
import { weekBoard } from "@/server/timeline";
import type { Bet, CheckInView, Member, Rule, User } from "@/server/types";

export default async function BetTodayPage({
  params,
  searchParams,
}: {
  params: Promise<{ betId: string }>;
  searchParams: Promise<{ feed?: string }>;
}) {
  const { user, bet, member } = await loadBetPage((await params).betId);
  const showAll = (await searchParams).feed === "all";
  const { today, from: weekStart } = currentWeek(bet);
  const lastDay = weekEnd(weekStart, bet);
  const members = await listMembers(bet.id);
  // An inspector who isn't taking part isn't on the board.
  const players = members.filter((m) => playedSince(m, weekStart));
  const [board, recent, finalizedWeeks, poolByWeek, rules, approvals] = await Promise.all([
    weekBoard(bet, players, weekStart, today),
    listCheckIns(bet, addDays(today, -13), today, user.id),
    listFinalizedWeeks(bet.id),
    poolWeeks(bet),
    listRules(bet.id),
    listSettleApprovals(bet.id),
  ]);
  const feed = showAll ? recent : recent.filter((c) => c.day >= addDays(today, -2));
  const finalized = new Set(finalizedWeeks.map((w) => w.week_start));
  const pool = poolByWeek.at(-1)?.total ?? 0;
  const owner = isOwner(bet, user.id);
  const postedToday = board.filter((r) => ["done", "pending", "rejected"].includes(r.days.find((d) => d.day === today)?.status ?? "")).length;
  const names = new Map(members.map((m) => [m.user_id, m.user_id === user.id ? "you" : m.name.split(" ")[0]]));
  const toReview = recent.filter((c) => c.review === "awaiting" && c.reviewers.includes(user.id) && c.my_vote === null).length;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0 space-y-5">
        {bet.inspector_nominee === user.id && (
          <Notice tone="warn">
            🕵️ <b>You&apos;ve been asked to be the inspector.</b> You&apos;d approve or reject every check-in and run the bet.{" "}
            <TextLink href={`/bets/${bet.id}/settings#inspector`}>Accept or decline</TextLink>
          </Notice>
        )}
        <TodayCard bet={bet} user={user} member={member} today={today} names={names} toReview={toReview} />

        <Card>
          <CardHeader
            title={`Week ${weekNumber(bet, weekStart)} · ${formatRange(weekStart, lastDay)}`}
            subtitle={`${postedToday} of ${players.length} checked in today. Scored when ${weekdayShort(lastDay)}, ${formatShort(lastDay)} ends.`}
            action={<Link href={`/bets/${bet.id}/weeks`} className={btn("ghost", "sm")}>History →</Link>}
          />
          <WeekBoard rows={board} meId={user.id} />
          <div className="mt-3 border-t pt-3">
            <Legend />
          </div>
        </Card>

        <Card id="feed">
          <CardHeader
            title="Proof feed"
            subtitle={`${showAll ? "Last 14 days" : "Last 3 days"}. A check-in turns green once ${bet.inspector_id ? "the inspector approves it" : "everyone else approves it"}. Photos are deleted after ${PROOF_RETENTION_DAYS} days.`}
            action={toReview > 0 ? <Badge tone="warn">{toReview} to review</Badge> : undefined}
          />
          {feed.length === 0 ? (
            <EmptyState title="No check-ins yet">Be the first to post proof today.</EmptyState>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {feed.map((c) => (
                <FeedItem key={c.id} c={c} bet={bet} me={user.id} today={today} locked={finalized.has(weekStartOf(bet, c.day))} names={names} />
              ))}
            </div>
          )}
          {!showAll && recent.length > feed.length && (
            <div className="mt-4 text-center">
              <Link href={`/bets/${bet.id}?feed=all#feed`} className={btn("secondary", "sm")}>
                Show the last 14 days ({recent.length - feed.length} more)
              </Link>
            </div>
          )}
        </Card>
      </div>

      <aside className="space-y-5">
        <Card>
          <CardHeader title="In the pool" action={<Link href={`/bets/${bet.id}/pool`} prefetch className={btn("ghost", "sm")}>Details →</Link>} />
          <div className="text-3xl font-bold">{formatMoney(pool, bet.currency)}</div>
          {approvals.length > 0 ? (
            <Link href={`/bets/${bet.id}/pool`} className="mt-2 block">
              <Notice tone="warn">
                <b>Settle requested</b> · {approvals.length} of {members.length} approved.{" "}
                {approvals.some((a) => a.user_id === user.id) ? "Waiting for the others." : "Tap to approve."}
              </Notice>
            </Link>
          ) : (
            <p className="mt-1 text-sm text-muted">
              Grows each time a week is scored, until everyone approves settling it.
              {(!bet.end_date || weekStart <= bet.end_date) && today >= bet.start_date && <> Next update when {weekdayShort(lastDay)}, {formatShort(lastDay)} ends.</>}
            </p>
          )}
          {poolByWeek.length > 0 && (
            <ul className="mt-3 space-y-1.5 border-t pt-3 text-sm">
              {poolByWeek.slice(-4).reverse().map((w) => (
                <li key={w.weekStart} className="flex justify-between gap-2">
                  <span className="min-w-0 truncate">
                    Week {w.number}{" "}
                    <span className="text-muted">· {w.payers.length ? w.payers.map((p) => p.name.split(" ")[0]).join(", ") : "everyone passed"}</span>
                  </span>
                  <span className={w.added ? "font-medium text-bad tabular-nums" : "text-muted tabular-nums"}>+{formatMoney(w.added, bet.currency)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <RulesCard bet={bet} rules={rules} owner={owner} members={members} />

        <MembersCard members={members} bet={bet} />
      </aside>
    </div>
  );
}

async function TodayCard({
  bet, user, member, today, names, toReview,
}: { bet: Bet; user: User; member: Member; today: string; names: Map<string, string>; toReview: number }) {
  const header = (
    <CardHeader
      title={`Today · ${formatDay(today)}`}
      subtitle={bet.require_proof ? (bet.allow_screenshots ? "Live photo or screenshot required" : "Live photo required") : "Proof optional"}
    />
  );

  if (today < bet.start_date) {
    return <Card>{header}<Notice>The bet starts on {formatDay(bet.start_date)}. Invite your friends in <TextLink href={`/bets/${bet.id}/settings`}>Settings</TextLink> meanwhile.</Notice></Card>;
  }
  if (bet.end_date && today > bet.end_date) {
    return <Card>{header}<Notice tone="neutral">This bet ended on {formatDay(bet.end_date)}. Check the final standings in the Pool tab.</Notice></Card>;
  }
  if (!playsOn(member, today)) {
    return (
      <Card>
        {header}
        <Notice tone="accent">
          🕵️ <b>You&apos;re the inspector.</b> You aren&apos;t taking part, so there&apos;s nothing for you to post. You approve or reject everyone&apos;s proof.
        </Notice>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {toReview > 0 ? <Badge tone="warn">{toReview} waiting for your review</Badge> : <span className="text-sm text-muted">Nothing waiting for your review.</span>}
          <a href="#feed" className={btn("secondary", "sm")}>Go to the proof feed</a>
        </div>
      </Card>
    );
  }
  const paused = await getPausedDay(bet.id, today);
  if (paused) {
    return <Card>{header}<Notice tone="pause">⏸️ The bet is paused today for everyone{paused.reason ? `: ${paused.reason}` : ""}. Nothing to post, and today doesn&apos;t count.</Notice></Card>;
  }

  const mine = await getCheckInFor(bet.id, user.id, today);
  if (mine) {
    const view = (await listCheckIns(bet, today, today, user.id)).find((c) => c.id === mine.id)!;
    const waiting = view.reviewers.filter((id) => !view.approver_ids.includes(id)).map((id) => names.get(id) ?? "someone").sort();
    const byInspector = view.reviewers.length === 1 && view.reviewers[0] === bet.inspector_id;
    return (
      <Card>
        {header}
        <div className="flex items-start gap-4">
          {mine.proof_path && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/api/proofs/${mine.id}`} alt="Your proof for today" className="candy h-16 w-16 shrink-0 rounded-2xl object-cover sm:h-20 sm:w-20" />
          )}
          <div className="min-w-0 flex-1">
            {view.review === "rejected" ? (
              <p className="font-extrabold text-bad">{byInspector ? "The inspector rejected your proof." : "Your proof was rejected."} Undo it and post a better one.</p>
            ) : view.review === "completed" ? (
              <p className="font-extrabold text-ok">Completed ✓ {byInspector ? "The inspector approved it." : "Everyone approved it."}</p>
            ) : (
              <>
                <p className="font-extrabold text-warn">Posted · awaiting approval</p>
                <p className="text-sm text-muted">
                  {byInspector
                    ? `Waiting for the inspector, ${waiting[0]}. It counts unless they reject it.`
                    : `Waiting for ${waiting.join(", ")}. It counts unless the group rejects it.`}
                </p>
              </>
            )}
            {mine.note && <p className="truncate text-sm text-muted">&ldquo;{mine.note}&rdquo;</p>}
            <div className="mt-1 flex items-center gap-2">
              <p className="text-xs text-muted">Posted {timeAgo(mine.created_at, now().getTime())}</p>
              <form action={undoCheckIn.bind(null, bet.id, mine.id)}>
                <SubmitButton variant="ghost" size="sm" pendingText="…">Undo</SubmitButton>
              </form>
            </div>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card>
      {header}
      <CheckInForm
        action={postCheckIn.bind(null, bet.id)}
        requireProof={!!bet.require_proof}
        allowScreenshots={!!bet.allow_screenshots}
        betName={bet.name}
        timeZone={bet.timezone}
        serverNow={now().getTime()}
      />
    </Card>
  );
}

const REVIEW_BADGE = {
  completed: { tone: "ok", label: "Completed ✓" },
  auto: { tone: "ok", label: "Counted" },
  awaiting: { tone: "warn", label: "Awaiting approval" },
  rejected: { tone: "bad", label: "Rejected" },
} as const;

function FeedItem({ c, bet, me, today, locked, names }: { c: CheckInView; bet: Bet; me: string; today: string; locked: boolean; names: Map<string, string> }) {
  const own = c.user_id === me;
  const canVote = !own && !locked && c.reviewers.includes(me);
  const waiting = c.reviewers.filter((id) => !c.approver_ids.includes(id));
  const byInspector = c.reviewers.length === 1 && c.reviewers[0] === bet.inspector_id;
  const badge = REVIEW_BADGE[c.review];
  return (
    <article className="clay-sm flex flex-col rounded-[24px] p-3.5">
      <header className="flex items-center gap-3">
        <UserAvatar name={c.user_name} id={c.user_id} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-bold">{c.user_name}{own && <span className="font-normal text-muted"> (you)</span>}</div>
          <div className="text-xs text-muted">
            {c.day === today ? "Today" : formatDay(c.day)} · {timeAgo(c.created_at, now().getTime())}
          </div>
        </div>
      </header>
      <div className="mt-2.5">
        <Badge tone={badge.tone}>
          {badge.label}
          {c.review === "awaiting" && c.reviewers.length > 0 && !byInspector && <span className="tabular-nums"> · {c.approves} of {c.reviewers.length} approved</span>}
        </Badge>
      </div>
      {c.proof_path ? (
        <a href={`/api/proofs/${c.id}`} target="_blank" rel="noreferrer" className="mt-3 block overflow-hidden rounded-2xl bg-surface-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/proofs/${c.id}`} alt={`${c.user_name}'s proof for ${formatDay(c.day)}`} loading="lazy" className="aspect-[4/3] w-full object-cover transition hover:opacity-90" />
        </a>
      ) : c.proof_removed_at ? (
        <div className="clay-inset mt-3 flex aspect-[4/3] items-center justify-center rounded-2xl px-4 text-center text-sm text-muted">
          📦 Photo deleted after {PROOF_RETENTION_DAYS} days
        </div>
      ) : null}
      {c.note && <p className="mt-2.5 text-[15px]">{c.note}</p>}
      {c.review === "awaiting" && waiting.length > 0 && byInspector && (
        <p className="mt-2 text-xs text-muted">{waiting[0] === me ? "Waiting for your review." : `Waiting for the inspector, ${names.get(waiting[0]) ?? "someone"}.`}</p>
      )}
      {c.review === "awaiting" && waiting.length > 0 && !byInspector && (
        <p className="mt-2 text-xs text-muted">
          {c.approver_ids.length > 0 && <>Approved by {c.approver_ids.map((id) => names.get(id)).join(", ")}. </>}
          Waiting for {waiting.map((id) => names.get(id) ?? "someone").sort().join(", ")}.
        </p>
      )}
      <footer className="mt-auto flex flex-wrap items-center gap-2 pt-3">
        {canVote ? (
          <>
            <form action={voteOnCheckIn.bind(null, bet.id, c.id, "approve")}>
              <SubmitButton size="sm" variant={c.my_vote === "approve" ? "ok" : "secondary"} pendingText="…">
                👍 {c.my_vote === "approve" ? "Approved" : "Approve"}
              </SubmitButton>
            </form>
            <form action={voteOnCheckIn.bind(null, bet.id, c.id, "reject")}>
              <SubmitButton size="sm" variant={c.my_vote === "reject" ? "danger" : "secondary"} pendingText="…">
                {byInspector ? (c.my_vote === "reject" ? "👎 Rejected" : "👎 Reject") : <>👎 Dispute{c.rejects ? ` · ${c.rejects}` : ""}</>}
              </SubmitButton>
            </form>
          </>
        ) : (
          <span className="text-xs text-muted">
            {byInspector ? (c.review === "completed" ? "✓ Approved by the inspector" : c.review === "rejected" ? "✗ Rejected by the inspector" : "🕵️ The inspector reviews this") : <>👍 {c.approves} · 👎 {c.rejects}</>}
            {locked && " · week scored, voting closed"}
          </span>
        )}
      </footer>
    </article>
  );
}

function MembersCard({ members, bet }: { members: Member[]; bet: Bet }) {
  return (
    <Card>
      <CardHeader title={`Members · ${members.length}`} action={<Link href={`/bets/${bet.id}/settings`} className={btn("ghost", "sm")}>Invite</Link>} />
      <ul className="space-y-2.5">
        {members.map((m) => (
          <li key={m.user_id} className="flex items-center gap-2.5">
            <UserAvatar name={m.name} id={m.user_id} size={28} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{m.name}</div>
              {m.user_id === bet.inspector_id && !isPlaying(m) ? (
                <div className="truncate text-xs text-muted">Not taking part</div>
              ) : (
                m.goal && <div className="truncate text-xs text-muted">{m.goal}</div>
              )}
            </div>
            <RoleBadge bet={bet} userId={m.user_id} />
          </li>
        ))}
      </ul>
      {members.length < 2 && (
        <div className="mt-3">
          <Stat label="Invite code" value={<span className="tracking-widest">{bet.invite_code}</span>} hint="Share it so friends can join" />
        </div>
      )}
    </Card>
  );
}

function RulesCard({ bet, rules, owner, members }: { bet: Bet; rules: Rule[]; owner: boolean; members: Member[] }) {
  const inspector = members.find((m) => m.user_id === bet.inspector_id);
  return (
    <Card id="rules">
      <CardHeader
        title="Rules"
        action={owner ? <Link href={`/bets/${bet.id}/settings#rules`} className={btn("ghost", "sm")}>Edit</Link> : undefined}
      />
      {rules.length > 0 ? (
        <ol className="list-decimal space-y-1.5 pl-5 text-sm">
          {rules.map((r) => (
            <li key={r.id}>{r.text}</li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted">{owner ? "No house rules yet. Add them in Settings." : "No house rules yet."}</p>
      )}
      <p className="mt-4 mb-1.5 border-t pt-3 text-xs font-medium tracking-wide text-muted uppercase">Scoring</p>
      <ul className="space-y-1.5 text-sm text-muted">
        <li>✅ Post proof each day before midnight ({bet.timezone}).</li>
        <li>📊 Pass each 7-day week with ≥ {bet.threshold_pct}% of the active days.</li>
        <li>💸 Fail a week: {formatMoney(bet.penalty_amount, bet.currency)} into the pool.</li>
        <li>⏸️ Only {inspector ? "the inspector" : "the creator"} can pause the bet. Paused days don&apos;t count for anyone.</li>
        {inspector ? (
          <li>
            🕵️ {inspector.name}, the inspector, approves or rejects every check-in
            {isPlaying(inspector) ? ". They take part too, so their own proof is reviewed by the rest of you." : " and isn't taking part."}
          </li>
        ) : (
          <li>👎 Proof is rejected if half the others dispute it.</li>
        )}
        <li>🤝 The pool settles when every member approves it on the Pool tab.</li>
      </ul>
    </Card>
  );
}

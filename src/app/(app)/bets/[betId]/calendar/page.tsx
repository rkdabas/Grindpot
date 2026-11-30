import Link from "next/link";
import { pauseDays, unpauseDay } from "@/actions/pauses";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Badge, btn, Card, CardHeader, cx, DAY_STATUS_LABEL, Legend, Notice, Stat } from "@/components/ui";
import { UserAvatar } from "@/components/UserAvatar";
import { addDays, addMonths, daysBetween, firstOfMonth, formatDay, formatMonth, lastOfMonth, monthOf, weekdayShort } from "@/domain/dates";
import { alignToWeek, weekNumber } from "@/domain/periods";
import { dayStatus, scorePeriod, type DayStatus } from "@/domain/scoring";
import { playedSince } from "@/domain/roles";
import { isOwner, loadBetPage } from "@/server/access";
import { betToday, listMembers, listPauses } from "@/server/repo";
import { loadTimelines } from "@/server/timeline";

const CELL: Record<DayStatus, string> = {
  done: "candy bg-gradient-to-br from-[#62d897] to-[#2fae6c] text-white font-bold",
  pending: "candy bg-gradient-to-br from-[#ffd88f] to-[#f4ae3d] text-[#6b3f00] font-bold",
  rejected: "candy bg-gradient-to-br from-[#ff93a7] to-[#e85a76] text-white font-bold",
  missed: "bg-bad-soft text-bad shadow-[inset_2px_2px_5px_rgba(255,255,255,0.8)]",
  paused: "bg-pause-soft text-pause shadow-[inset_2px_2px_5px_rgba(255,255,255,0.8)]",
  today: "border-2 border-dashed border-accent bg-surface text-accent font-bold",
  upcoming: "clay-inset text-muted",
  inactive: "text-muted/50",
};

export default async function CalendarPage({
  params,
  searchParams,
}: {
  params: Promise<{ betId: string }>;
  searchParams: Promise<{ m?: string; u?: string }>;
}) {
  const { user, bet } = await loadBetPage((await params).betId);
  const sp = await searchParams;
  const today = betToday(bet);
  const everyone = await listMembers(bet.id);
  // Calendars of everyone with days that count (an inspector who never took part has none).
  const members = everyone.filter((m) => playedSince(m, bet.start_date));
  const owner = isOwner(bet, user.id);
  const ownerLabel = bet.inspector_id
    ? `${everyone.find((m) => m.user_id === bet.inspector_id)?.name ?? "The inspector"}, the inspector,`
    : `${everyone.find((m) => m.user_id === bet.created_by)?.name ?? "The creator"}, who created this bet,`;
  const viewing =
    members.find((m) => m.user_id === sp.u) ?? members.find((m) => m.user_id === user.id) ?? members[0] ?? everyone.find((m) => m.user_id === user.id)!;

  const minMonth = monthOf(bet.start_date);
  const maxMonth = addMonths(monthOf(today), 3);
  const requested = /^\d{4}-\d{2}$/.test(sp.m ?? "") ? sp.m! : monthOf(today);
  const month = requested < minMonth ? minMonth : requested > maxMonth ? maxMonth : requested;

  // Rows follow the bet's 7-day weeks, so each row is exactly one scored week.
  const first = firstOfMonth(month);
  const last = lastOfMonth(month);
  const gridDays = daysBetween(alignToWeek(bet, first), addDays(alignToWeek(bet, last), 6));
  const rows = Array.from({ length: gridDays.length / 7 }, (_, i) => gridDays.slice(i * 7, i * 7 + 7));
  const t = (await loadTimelines(bet, [viewing], gridDays[0], gridDays[gridDays.length - 1])).get(viewing.user_id)!;
  const score = scorePeriod(daysBetween(first, last), today, t);
  const pausesThisMonth = await listPauses(bet.id, first, last);
  const pauseReason = new Map((await listPauses(bet.id, gridDays[0], gridDays[gridDays.length - 1])).map((p) => [p.day, p.reason]));

  const upcoming = await listPauses(bet.id, today, addDays(today, 366));
  const href = (m: string, u = viewing.user_id) => `/bets/${bet.id}/calendar?m=${m}&u=${u}`;
  const thisMonth = monthOf(today);
  const canPause = !bet.end_date || today <= bet.end_date;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
      <Card className="min-w-0">
        <div className="mb-4 flex flex-wrap gap-2">
          {members.map((m) => (
            <Link
              key={m.user_id}
              href={href(month, m.user_id)}
              className={cx(
                "inline-flex items-center gap-2 rounded-full border py-1 pr-3 pl-1 text-sm transition",
                m.user_id === viewing.user_id ? "border-accent bg-accent-soft text-accent" : "hover:border-accent/50",
              )}
            >
              <UserAvatar name={m.name} id={m.user_id} size={22} />
              {m.user_id === user.id ? "You" : m.name}
            </Link>
          ))}
        </div>

        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{formatMonth(month)}</h2>
          <div className="flex gap-1">
            <Link aria-label="Previous month" href={href(addMonths(month, -1))} className={btn("secondary", "sm", month <= minMonth ? "pointer-events-none opacity-40" : "")}>←</Link>
            <Link href={href(thisMonth)} className={btn("secondary", "sm")}>Today</Link>
            <Link aria-label="Next month" href={href(addMonths(month, 1))} className={btn("secondary", "sm", month >= maxMonth ? "pointer-events-none opacity-40" : "")}>→</Link>
          </div>
        </div>

        <div className="grid grid-cols-[2rem_repeat(7,minmax(0,1fr))] gap-1 text-center text-xs font-medium text-muted sm:grid-cols-[2.5rem_repeat(7,minmax(0,1fr))]">
          <div className="py-1" title="Bet week">Wk</div>
          {rows[0].map((d) => (
            <div key={d} className="py-1">{weekdayShort(d)}</div>
          ))}
        </div>
        <div className="space-y-1">
          {rows.map((week) => {
            const n = week[0] >= bet.start_date ? weekNumber(bet, week[0]) : null;
            return (
              <div key={week[0]} className="grid grid-cols-[2rem_repeat(7,minmax(0,1fr))] gap-1 sm:grid-cols-[2.5rem_repeat(7,minmax(0,1fr))]">
                <div className="flex items-center justify-center text-[11px] font-medium text-muted tabular-nums">{n ? `W${n}` : ""}</div>
                {week.map((d) => {
                  const s = dayStatus(d, today, t);
                  const inMonth = monthOf(d) === month;
                  const reason = pauseReason.get(d);
                  return (
                    <div
                      key={d}
                      title={`${formatDay(d)}: ${DAY_STATUS_LABEL[s]}${reason ? ` (${reason})` : ""}`}
                      className={cx("flex aspect-square flex-col items-center justify-center rounded-xl text-sm tabular-nums sm:rounded-2xl", CELL[s], !inMonth && "opacity-35")}
                    >
                      {Number(d.slice(8))}
                      {s === "paused" && <span className="text-[9px] leading-none" aria-hidden>‖</span>}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
        <div className="mt-4">
          <Legend />
        </div>

        <div className="mt-5 grid grid-cols-3 gap-2">
          <Stat label="Done" value={`${score.completed}/${score.eligible}`} hint="active days so far" />
          <Stat label="Score" value={score.pct === null ? "–" : `${score.pct}%`} hint={formatMonth(month).split(" ")[0]} />
          <Stat label="Paused" value={pausesThisMonth.length} hint={`day${pausesThisMonth.length === 1 ? "" : "s"}, for everyone`} />
        </div>
      </Card>

      <aside className="space-y-5">
        <Card>
          <CardHeader
            title="Pause the bet"
            subtitle="A paused day counts for no one: nobody needs to check in, and it's left out of everyone's score."
          />
          {owner ? (
            canPause ? (
              <ActionForm action={pauseDays.bind(null, bet.id)} resetOnSuccess>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="label" htmlFor="pause-from">From</label>
                    <input id="pause-from" name="from" type="date" required min={today} max={bet.end_date ?? undefined} defaultValue={today} className="input" />
                  </div>
                  <div>
                    <label className="label" htmlFor="pause-to">To <span className="font-normal text-muted">(optional)</span></label>
                    <input id="pause-to" name="to" type="date" min={today} max={bet.end_date ?? undefined} className="input" />
                  </div>
                </div>
                <input name="reason" maxLength={120} placeholder="Why? e.g. Diwali, group trip" className="input" aria-label="Reason" />
                <SubmitButton variant="secondary" pendingText="Pausing…">Pause for everyone</SubmitButton>
              </ActionForm>
            ) : (
              <p className="text-sm text-muted">This bet has ended.</p>
            )
          ) : (
            <Notice tone="neutral">Only {ownerLabel} can pause it. Ask them if the group needs a break.</Notice>
          )}

          <p className="mt-5 mb-1 text-xs font-medium tracking-wide text-muted uppercase">Coming up</p>
          {upcoming.length === 0 ? (
            <p className="text-sm text-muted">No paused days planned.</p>
          ) : (
            <ul className="divide-y">
              {upcoming.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="font-medium">⏸️ {p.day === today ? "Today" : formatDay(p.day)}</span>
                    {p.reason && <span className="block truncate text-xs text-muted">{p.reason}</span>}
                  </span>
                  {owner ? (
                    <form action={unpauseDay.bind(null, bet.id, p.id)}>
                      <SubmitButton variant="ghost" size="sm" pendingText="…">Remove</SubmitButton>
                    </form>
                  ) : (
                    p.day === today && <Badge tone="pause">Today</Badge>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
        {viewing.user_id !== user.id && (
          <p className="px-1 text-xs text-muted">You&apos;re viewing {viewing.name}&apos;s calendar.</p>
        )}
      </aside>
    </div>
  );
}

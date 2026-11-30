import { LeaderboardChart, type ChartSeries, type ChartWeek } from "@/components/LeaderboardChart";
import { StreakRace } from "@/components/StreakRace";
import { WeekBoard } from "@/components/WeekBoard";
import { Badge, Card, CardHeader, cx, EmptyState } from "@/components/ui";
import { UserAvatar } from "@/components/UserAvatar";
import { formatRange, formatShort, weekdayShort } from "@/domain/dates";
import { weekEnd, weekNumber } from "@/domain/periods";
import { formatMoney } from "@/lib/format";
import { playedSince } from "@/domain/roles";
import { loadBetPage } from "@/server/access";
import { currentWeek, listFinalizedWeeks, listMembers, listWeekResults } from "@/server/repo";
import { weekBoard } from "@/server/timeline";

const CHART_WEEKS = 16;
const CHART_SERIES = 8; // the palette has 8 validated colours; never reuse one

export default async function WeeksPage({ params }: { params: Promise<{ betId: string }> }) {
  const { user, bet } = await loadBetPage((await params).betId);
  const { today, from: weekStart } = currentWeek(bet);
  const lastDay = weekEnd(weekStart, bet);
  // An inspector who isn't taking part isn't ranked, charted or raced.
  const members = (await listMembers(bet.id)).filter((m) => playedSince(m, bet.start_date));
  const isLive = today >= bet.start_date && (!bet.end_date || today <= bet.end_date);
  const board = await weekBoard(bet, members.filter((m) => playedSince(m, weekStart)), weekStart, today);
  const live = isLive ? board : null;
  const weeks = await listFinalizedWeeks(bet.id);
  const results = await listWeekResults(bet.id);

  // ---- chart: oldest week first; a member keeps the same colour (by join order) whatever their rank ----
  const shown = [...weeks].reverse().slice(-CHART_WEEKS);
  const chartWeeks: ChartWeek[] = shown.map((w) => ({
    label: `W${weekNumber(bet, w.week_start)}`,
    range: formatRange(w.week_start, w.week_end),
    short: formatShort(w.week_start),
    threshold: w.threshold_pct,
  }));
  const byJoin = [...members].sort((a, b) => a.joined_on.localeCompare(b.joined_on) || a.name.localeCompare(b.name));
  const series: ChartSeries[] = byJoin.slice(0, CHART_SERIES).map((m, i) => ({
    id: m.user_id,
    name: m.name,
    slot: i + 1,
    me: m.user_id === user.id,
    points: shown.map((w) => {
      const r = results.find((x) => x.week_start === w.week_start && x.user_id === m.user_id);
      return r
        ? { pct: r.score_pct, rank: r.rank, passed: !!r.passed, penalty: r.penalty, completed: r.completed_days, eligible: r.eligible_days }
        : null;
    }),
  }));

  // All-time table
  const totals = members
    .map((m) => {
      const mine = results.filter((r) => r.user_id === m.user_id && r.score_pct !== null);
      const eligible = mine.reduce((s, r) => s + r.eligible_days, 0);
      const completed = mine.reduce((s, r) => s + r.completed_days, 0);
      return {
        m,
        scored: mine.length,
        passed: mine.filter((r) => r.passed).length,
        wins: mine.filter((r) => r.rank === 1).length,
        pct: eligible ? Math.round((completed * 100) / eligible) : null,
        penalties: results.filter((r) => r.user_id === m.user_id).reduce((s, r) => s + r.penalty, 0),
      };
    })
    .sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1) || a.m.name.localeCompare(b.m.name));

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader title="🏁 Streak race" subtitle="Who's on the longest run of check-ins right now. Friends on the same streak share a place." />
        <StreakRace runners={board.map((r) => ({ id: r.member.user_id, name: r.name, streak: r.streak }))} meId={user.id} />
      </Card>

      {weeks.length > 0 && (
        <Card>
          <CardHeader
            title="Weekly scores"
            subtitle={`${weeks.length > CHART_WEEKS ? `Last ${CHART_WEEKS} of ${weeks.length}` : `${weeks.length}`} scored week${weeks.length === 1 ? "" : "s"}. Hover or use the arrow keys to see everyone's week.`}
          />
          <LeaderboardChart weeks={chartWeeks} series={series} currency={bet.currency} />
          {members.length > CHART_SERIES && (
            <p className="mt-2 text-xs text-muted">The chart shows the first {CHART_SERIES} members to join. Everyone is in the table below.</p>
          )}
        </Card>
      )}

      {live && (
        <Card>
          <CardHeader
            title={`Week ${weekNumber(bet, weekStart)} · ${formatRange(weekStart, lastDay)}`}
            subtitle={`Live. Scores lock in when ${weekdayShort(lastDay)}, ${formatShort(lastDay)} ends.`}
          />
          <WeekBoard rows={live} meId={user.id} goals />
        </Card>
      )}

      {weeks.length > 0 && (
        <Card>
          <CardHeader title="All-time standings" subtitle={`${weeks.length} finished week${weeks.length === 1 ? "" : "s"}`} />
          <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <table className="w-full min-w-[480px] text-sm">
              <thead className="text-left text-xs text-muted">
                <tr>
                  <th className="pb-2 font-medium">Member</th>
                  <th className="pb-2 text-right font-medium">Avg score</th>
                  <th className="pb-2 text-right font-medium">Weeks passed</th>
                  <th className="pb-2 text-right font-medium">🥇 Wins</th>
                  <th className="pb-2 text-right font-medium">Paid in</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {totals.map((t) => (
                  <tr key={t.m.user_id}>
                    <td className="py-2.5">
                      <span className="flex items-center gap-2">
                        <UserAvatar name={t.m.name} id={t.m.user_id} size={26} />
                        {t.m.name}
                      </span>
                    </td>
                    <td className="py-2.5 text-right font-semibold tabular-nums">{t.pct === null ? "–" : `${t.pct}%`}</td>
                    <td className="py-2.5 text-right tabular-nums">{t.passed}/{t.scored}</td>
                    <td className="py-2.5 text-right tabular-nums">{t.wins}</td>
                    <td className={cx("py-2.5 text-right tabular-nums", t.penalties > 0 && "text-bad")}>{formatMoney(t.penalties, bet.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {weeks.length === 0 ? (
        <EmptyState title="No scored weeks yet">
          Week 1 is scored when {formatShort(weekEnd(bet.start_date, bet))} ends. The chart and results show up here after that.
        </EmptyState>
      ) : (
        weeks.map((w) => {
          const rows = results.filter((r) => r.week_start === w.week_start);
          return (
            <Card key={w.week_start}>
              <CardHeader
                title={`Week ${weekNumber(bet, w.week_start)} · ${formatRange(w.week_start, w.week_end)}`}
                subtitle={`Pass mark ${w.threshold_pct}% · ${formatMoney(w.penalty_amount, bet.currency)} penalty`}
                action={
                  rows.some((r) => !r.passed) ? (
                    <Badge tone="bad">+{formatMoney(rows.reduce((s, r) => s + r.penalty, 0), bet.currency)} to pool</Badge>
                  ) : (
                    <Badge tone="ok">Everyone passed</Badge>
                  )
                }
              />
              <ol className="divide-y">
                {rows.map((r) => (
                  <li key={r.user_id} className="flex items-center gap-3 py-2.5">
                    <span className={cx("w-6 text-center text-sm font-semibold tabular-nums", r.rank === 1 ? "text-accent" : "text-muted")}>
                      {r.rank === 1 ? "🥇" : r.rank === 2 ? "🥈" : r.rank === 3 ? "🥉" : (r.rank ?? "–")}
                    </span>
                    <UserAvatar name={r.name} id={r.user_id} size={28} />
                    <span className="min-w-0 flex-1 truncate font-medium">
                      {r.name}
                      {r.user_id === user.id && <span className="font-normal text-muted"> (you)</span>}
                    </span>
                    <span className="text-xs text-muted tabular-nums">{r.completed_days}/{r.eligible_days} days</span>
                    <span className="w-12 text-right font-semibold tabular-nums">{r.score_pct === null ? "–" : `${r.score_pct}%`}</span>
                    <span className="w-24 text-right">
                      {r.score_pct === null ? (
                        <Badge>Exempt</Badge>
                      ) : r.passed ? (
                        <Badge tone="ok">Passed</Badge>
                      ) : (
                        <Badge tone="bad">−{formatMoney(r.penalty, bet.currency)}</Badge>
                      )}
                    </span>
                  </li>
                ))}
              </ol>
            </Card>
          );
        })
      )}
    </div>
  );
}

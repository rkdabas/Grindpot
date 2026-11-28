import { weekdayLetter } from "@/domain/dates";
import type { BoardRow } from "@/server/timeline";
import { Badge, cx, DayDot } from "./ui";
import { UserAvatar } from "./UserAvatar";

function LiveStatus({ row }: { row: BoardRow }) {
  if (row.pct === null && row.remaining === 0) return <Badge>Exempt</Badge>;
  if (row.needed === null) return <Badge tone="bad">Can&apos;t pass</Badge>;
  if (row.needed === 0) return <Badge tone="ok">Safe ✓</Badge>;
  if (row.needed === row.remaining) return <Badge tone="warn">Needs all {row.remaining}</Badge>;
  return <Badge tone="neutral">Needs {row.needed} of {row.remaining}</Badge>;
}

export function WeekBoard({ rows, meId, goals = false }: { rows: BoardRow[]; meId: string; goals?: boolean }) {
  return (
    <ol className="space-y-1">
      {rows.map((r) => {
        const me = r.member.user_id === meId;
        return (
          <li
            key={r.member.user_id}
            className={cx(
              "flex flex-col gap-2.5 rounded-2xl px-2.5 py-2.5 sm:flex-row sm:items-center sm:gap-3",
              me ? "clay-inset" : "",
            )}
          >
            <div className="flex min-w-0 items-center gap-2.5 sm:w-44 sm:shrink-0">
              <span className={cx("w-5 shrink-0 text-center text-sm font-semibold tabular-nums", r.rank === 1 ? "text-accent" : "text-muted")}>
                {r.rank ?? "–"}
              </span>
              <UserAvatar name={r.name} id={r.member.user_id} />
              <div className="min-w-0">
                <div className="truncate font-bold" title={me ? "You" : undefined}>{r.name}</div>
                <div className="truncate text-xs text-muted">
                  {goals && r.member.goal ? r.member.goal : r.streak > 0 ? `🔥 ${r.streak}-day streak` : "No streak yet"}
                </div>
              </div>
            </div>
            <div className="flex gap-1 pl-[3.25rem] sm:flex-1 sm:pl-0">
              {r.days.map((d) => (
                <DayDot key={d.day} status={d.status} label={weekdayLetter(d.day)} />
              ))}
            </div>
            <div className="flex items-center gap-3 pl-[3.25rem] sm:shrink-0 sm:pl-0">
              <div className="flex items-baseline gap-1.5 sm:block sm:text-right sm:leading-tight">
                <div className="font-extrabold tabular-nums">{r.pct === null ? "–" : `${r.pct}%`}</div>
                <div className="text-[11px] text-muted tabular-nums">{r.completed}/{r.eligible} days</div>
              </div>
              <LiveStatus row={r} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

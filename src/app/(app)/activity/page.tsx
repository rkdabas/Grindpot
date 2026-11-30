import Link from "next/link";
import { markAllReadAction } from "@/actions/misc";
import { SubmitButton } from "@/components/forms";
import { Card, cx, EmptyState } from "@/components/ui";
import { timeAgo } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { listNotifications } from "@/server/notify";

export const metadata = { title: "Activity" };

const ICON: Record<string, string> = {
  member_joined: "👋",
  check_in: "📸",
  dispute: "🤨",
  rejected: "🚫",
  approved: "✅",
  pause: "⏸️",
  rest_day: "⏸️",
  rules_changed: "📜",
  bet_deleted: "🗑️",
  reminder: "⏰",
  week_results: "🏆",
  settle_requested: "🤝",
  inspector_asked: "🕵️",
  inspector_answer: "🕵️",
  inspector_appointed: "🕵️",
  pool_settled: "💸",
  month_settled: "💸", // older notifications, from before the pool was settled by approval
  transfer_paid: "✅",
};

export default async function ActivityPage() {
  const user = await requireUser();
  const items = await listNotifications(user.id);
  const unread = items.filter((n) => !n.read_at).length;
  const ts = now().getTime();

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-5 flex items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">Activity</h1>
          <p className="text-sm text-muted">{unread ? `${unread} unread` : "You're all caught up."}</p>
        </div>
        {unread > 0 && (
          <form action={markAllReadAction}>
            <SubmitButton variant="secondary" size="sm">Mark all read</SubmitButton>
          </form>
        )}
      </div>
      {items.length === 0 ? (
        <EmptyState title="Nothing yet">Check-ins from friends, reminders, weekly results and settlements will show up here.</EmptyState>
      ) : (
        <Card className="p-0 sm:p-0">
          <ul className="divide-y">
            {items.map((n) => (
              <li key={n.id}>
                <Link
                  href={`/notifications/open/${n.id}`}
                  prefetch={false}
                  className={cx("flex gap-3 px-4 py-3.5 transition hover:bg-surface-2 sm:px-5", !n.read_at && "bg-accent-soft/40")}
                >
                  <span className="mt-0.5 text-xl" aria-hidden>{ICON[n.type] ?? "🔔"}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start justify-between gap-2">
                      <span className={cx("text-[15px]", !n.read_at && "font-semibold")}>{n.title}</span>
                      <span className="shrink-0 text-xs text-muted">{timeAgo(n.created_at, ts)}</span>
                    </span>
                    <span className="mt-0.5 block text-sm text-muted">{n.body}</span>
                  </span>
                  {!n.read_at && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-accent" aria-label="Unread" />}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

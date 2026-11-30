import Link from "next/link";
import type { ReactNode } from "react";
import { TabNav } from "@/components/nav";
import { Badge } from "@/components/ui";
import { addDays, formatDay, weekdayShort } from "@/domain/dates";
import { formatMoney } from "@/lib/format";
import { requireMember } from "@/server/access";
import { betToday, getUser } from "@/server/repo";

export async function generateMetadata({ params }: { params: Promise<{ betId: string }> }) {
  const { bet } = await requireMember((await params).betId);
  return { title: bet.name };
}

export default async function BetLayout({ children, params }: { children: ReactNode; params: Promise<{ betId: string }> }) {
  const { bet } = await requireMember((await params).betId);
  const today = betToday(bet);
  const ended = !!bet.end_date && today > bet.end_date;
  const inspector = bet.inspector_id ? await getUser(bet.inspector_id) : null;

  return (
    <div className="space-y-5">
      <div>
        <Link href="/bets" className="text-sm font-bold text-muted hover:text-fg">← Your bets</Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h1 className="text-3xl font-extrabold tracking-tight">{bet.name}</h1>
            <p className="mt-0.5 max-w-2xl text-muted">{bet.goal}</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Badge tone="accent">Pass ≥ {bet.threshold_pct}% / week</Badge>
            <Badge tone="bad">{formatMoney(bet.penalty_amount, bet.currency)} per failed week</Badge>
            <Badge tone="pause">Weeks run {weekdayShort(bet.start_date)} → {weekdayShort(addDays(bet.start_date, 6))}</Badge>
            {inspector && <Badge tone="accent">🕵️ Inspector: {inspector.name.split(" ")[0]}</Badge>}
            {ended ? (
              <Badge>Ended {formatDay(bet.end_date!)}</Badge>
            ) : today < bet.start_date ? (
              <Badge tone="warn">Starts {formatDay(bet.start_date)}</Badge>
            ) : bet.end_date ? (
              <Badge>Ends {formatDay(bet.end_date)}</Badge>
            ) : null}
          </div>
        </div>
      </div>
      <TabNav betId={bet.id} />
      {children}
    </div>
  );
}

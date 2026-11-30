import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { joinBet } from "@/actions/bets";
import { SubmitButton } from "@/components/forms";
import { Badge, btn, Card } from "@/components/ui";
import { UserAvatar } from "@/components/UserAvatar";
import { addDays, formatDay, weekdayShort } from "@/domain/dates";
import { formatMoney } from "@/lib/format";
import { getCurrentUser } from "@/server/auth";
import { betToday, getBetByCode, getMembership, listMembers } from "@/server/repo";

export const metadata = { title: "Join a bet" };

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const bet = await getBetByCode(code);
  if (!bet) notFound();
  const user = await getCurrentUser();
  if (user && (await getMembership(bet.id, user.id))) redirect(`/bets/${bet.id}`);
  const members = await listMembers(bet.id);
  const ended = !!bet.end_date && betToday(bet) > bet.end_date;
  const next = `/join/${bet.invite_code}`;
  const inspector = members.find((m) => m.user_id === bet.inspector_id);

  return (
    <div className="mx-auto max-w-md py-4">
      <Card>
        <p className="text-sm font-medium text-accent">You&apos;re invited to a bet</p>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight">{bet.name}</h1>
        <p className="mt-1 text-muted">{bet.goal}</p>
        <div className="mt-4 flex flex-wrap gap-1.5">
          <Badge tone="accent">Pass ≥ {bet.threshold_pct}% / week</Badge>
          <Badge tone="bad">{formatMoney(bet.penalty_amount, bet.currency)} per failed week</Badge>
          <Badge tone="pause">Weeks run {weekdayShort(bet.start_date)} → {weekdayShort(addDays(bet.start_date, 6))}</Badge>
          <Badge>Started {formatDay(bet.start_date)}</Badge>
        </div>
        <p className="mt-3 text-sm text-muted">
          {inspector
            ? `🕵️ ${inspector.name} is the inspector: they approve or reject every check-in and run the bet.`
            : "Members review each other's check-ins. The creator can appoint an inspector to do it instead."}
        </p>
        <div className="mt-5 flex items-center gap-2">
          <div className="flex -space-x-2">
            {members.slice(0, 6).map((m) => (
              <span key={m.user_id} className="rounded-full ring-2 ring-surface">
                <UserAvatar name={m.name} id={m.user_id} size={30} />
              </span>
            ))}
          </div>
          <span className="text-sm text-muted">
            {members.map((m) => m.name.split(" ")[0]).slice(0, 3).join(", ")}
            {members.length > 3 ? ` and ${members.length - 3} more` : ""}
          </span>
        </div>
        <div className="mt-6">
          {ended ? (
            <p className="text-sm text-muted">This bet has ended.</p>
          ) : user ? (
            <form action={joinBet.bind(null, bet.invite_code)}>
              <SubmitButton size="lg" className="w-full" pendingText="Joining…">Join as {user.name}</SubmitButton>
              <p className="hint text-center">
                Your score starts counting from today.{!bet.inspector_id && " Joining to be the inspector? Join, then the creator can ask you."}
              </p>
            </form>
          ) : (
            <div className="grid gap-2">
              <Link href={`/signup?next=${encodeURIComponent(next)}`} className={btn("primary", "lg")}>Sign up to join</Link>
              <Link href={`/login?next=${encodeURIComponent(next)}`} className={btn("secondary", "lg")}>I already have an account</Link>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}

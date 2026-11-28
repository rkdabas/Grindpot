import Link from "next/link";
import { createBetAction } from "@/actions/bets";
import { BetForm } from "@/components/BetForm";
import { Card } from "@/components/ui";
import { addDays, todayIn } from "@/domain/dates";
import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";

export const metadata = { title: "New bet" };

export default async function NewBetPage() {
  await requireUser();
  // Earliest date any timezone could still be on; the server re-checks against the bet's timezone.
  const minDate = addDays(todayIn("UTC", now()), -1);
  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/" className="text-sm text-muted hover:text-fg">← Back</Link>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight">Create a bet</h1>
      <p className="mt-1 text-muted">Set the goal and the stakes. You&apos;ll get an invite code to share right after.</p>
      <Card className="mt-6">
        <BetForm
          action={createBetAction}
          creating
          minDate={minDate}
          submitLabel="Create bet"
          defaults={{
            name: "",
            goal: "",
            start_date: "",
            end_date: null,
            threshold_pct: 70,
            penalty_amount: 100,
            currency: "₹",
            require_proof: true,
            allow_screenshots: false,
            reminder_hour: 20,
          }}
        />
      </Card>
    </div>
  );
}

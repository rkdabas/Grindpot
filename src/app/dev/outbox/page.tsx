import { notFound } from "next/navigation";
import { Badge, Card, CardHeader, EmptyState } from "@/components/ui";
import { timeAgo } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { emailProvider, listEmailOutbox } from "@/server/email";

export const metadata = { title: "Dev outbox" };

const tone = (status: string) => (status === "failed" ? "bad" : status === "sent" ? "ok" : "neutral");

/** Development aid: every email the app tried to send, so the flows can be checked without an SMTP server. */
export default async function OutboxPage() {
  if (process.env.NODE_ENV === "production" && emailProvider() === "smtp") notFound();
  await requireUser();
  const emails = await listEmailOutbox();
  const ts = now().getTime();

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <h1 className="text-3xl font-extrabold tracking-tight">Dev outbox</h1>
      <Card>
        <CardHeader title={`Emails · ${emails.length}`} subtitle={`Provider: ${emailProvider()}`} />
        {emails.length === 0 ? (
          <EmptyState title="No emails yet">The daily reminder goes out at the bet&apos;s reminder hour to anyone who hasn&apos;t checked in.</EmptyState>
        ) : (
          <ul className="divide-y">
            {emails.map((r) => (
              <li key={r.id} className="py-3">
                <div className="flex items-center justify-between gap-2 text-xs text-muted">
                  <span>
                    To <b className="text-fg">{r.name ?? "unknown"}</b> · {r.to_email}
                  </span>
                  <span className="flex items-center gap-2">
                    <Badge tone={tone(r.status)}>{r.status}</Badge>
                    {timeAgo(r.created_at, ts)}
                  </span>
                </div>
                <p className="mt-1 font-bold">{r.subject}</p>
                <p className="mt-1 text-sm whitespace-pre-line text-muted">{r.body}</p>
                {r.error && <p className="mt-1 text-xs text-bad">{r.error}</p>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

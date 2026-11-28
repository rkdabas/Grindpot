import Link from "next/link";
import { logout } from "@/actions/auth";
import { removeAvatar, sendTestEmail, updateAvatar, updateProfile } from "@/actions/misc";
import { AvatarUpload } from "@/components/AvatarUpload";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Badge, Card, CardHeader, Notice } from "@/components/ui";
import { avatarSrc } from "@/lib/avatar";
import { requireUser } from "@/server/auth";
import { emailProvider } from "@/server/email";
import { storageProvider } from "@/server/storage";

export const metadata = { title: "Profile" };

export default async function ProfilePage() {
  const user = await requireUser();
  const email = emailProvider();

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold tracking-tight">Your profile</h1>
        <form action={logout}>
          <SubmitButton variant="secondary" size="sm" pendingText="Logging out…">Log out</SubmitButton>
        </form>
      </div>

      <Card>
        <CardHeader title="Profile photo" subtitle={storageProvider() === "cloudinary" ? "Stored on Cloudinary." : "Stored on this server."} />
        <AvatarUpload
          action={updateAvatar}
          removeAction={removeAvatar}
          user={{ id: user.id, name: user.name, src: avatarSrc(user), uploaded: !!user.avatar_path }}
        />
      </Card>

      <Card>
        <CardHeader
          title="Account & reminders"
          subtitle={
            <span className="inline-flex flex-wrap items-center gap-2">
              {user.email}
              {user.google_sub && <Badge tone="accent">Google sign-in</Badge>}
            </span>
          }
        />
        <ActionForm action={updateProfile}>
          <div>
            <label className="label" htmlFor="name">Name</label>
            <input id="name" name="name" required maxLength={40} defaultValue={user.name} className="input" />
          </div>
          <label className="flex items-start gap-3">
            <input type="checkbox" name="email_reminders" defaultChecked={!!user.email_reminders} className="mt-1 h-4 w-4 accent-[var(--accent)]" />
            <span>
              <span className="block text-sm font-bold">Daily email reminder</span>
              <span className="block text-xs text-muted">
                One email a day, only on days you haven&apos;t checked in by the bet&apos;s reminder time. It lists every bet still waiting for you.
              </span>
            </span>
          </label>
          <SubmitButton>Save</SubmitButton>
        </ActionForm>
      </Card>

      <Card>
        <CardHeader
          title="Test email"
          subtitle={email === "smtp" ? "Sent through your SMTP server." : "Email isn't configured yet, so it goes to the dev outbox."}
        />
        <div className="flex flex-wrap gap-2">
          <ActionForm action={sendTestEmail}>
            <SubmitButton variant="secondary" size="sm" pendingText="Sending…">Send me a test email</SubmitButton>
          </ActionForm>
        </div>
        {email === "console" && (
          <div className="mt-3">
            <Notice tone="neutral">
              Set <code>SMTP_URL</code> to send real emails (see the README for free Gmail or Brevo setups). Until then, see{" "}
              <Link href="/dev/outbox" className="font-bold underline">the dev outbox</Link>.
            </Notice>
          </div>
        )}
      </Card>
    </div>
  );
}

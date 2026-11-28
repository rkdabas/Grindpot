import Link from "next/link";
import { redirect } from "next/navigation";
import { signup } from "@/actions/auth";
import { ActionForm, SubmitButton } from "@/components/forms";
import { GoogleButton, googleError, OrDivider } from "@/components/GoogleButton";
import { Card, Notice } from "@/components/ui";
import { safeNext } from "@/lib/forms";
import { getCurrentUser } from "@/server/auth";
import { showGoogleButton } from "@/server/google";

export const metadata = { title: "Sign up" };

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next);
  const error = googleError(sp.error);
  if (await getCurrentUser()) redirect(next);

  return (
    <div className="mx-auto max-w-sm py-6">
      <h1 className="text-3xl font-extrabold tracking-tight">Create your account</h1>
      <p className="mt-1 text-muted">
        {next.startsWith("/join/") ? "Sign up to join your friends' bet." : "It takes 20 seconds."}
      </p>
      <Card className="mt-6">
        {error && (
          <div className="mb-4">
            <Notice tone="bad">{error}</Notice>
          </div>
        )}
        {showGoogleButton() && (
          <>
            <GoogleButton next={next} />
            <OrDivider />
          </>
        )}
        <ActionForm action={signup}>
          <input type="hidden" name="next" value={next} />
          <div>
            <label className="label" htmlFor="name">Your name</label>
            <input id="name" name="name" required maxLength={40} autoComplete="name" className="input" />
          </div>
          <div>
            <label className="label" htmlFor="email">Email</label>
            <input id="email" name="email" type="email" required autoComplete="email" className="input" />
          </div>
          <div>
            <label className="label" htmlFor="password">Password</label>
            <input id="password" name="password" type="password" required minLength={6} autoComplete="new-password" className="input" />
            <p className="hint">At least 6 characters.</p>
          </div>
          <SubmitButton className="w-full" pendingText="Creating account…">Sign up</SubmitButton>
        </ActionForm>
      </Card>
      <p className="mt-4 text-center text-sm text-muted">
        Already have an account? <Link href={`/login?next=${encodeURIComponent(next)}`} className="font-medium text-accent hover:underline">Log in</Link>
      </p>
    </div>
  );
}

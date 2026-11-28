import Link from "next/link";
import { redirect } from "next/navigation";
import { login } from "@/actions/auth";
import { ActionForm, SubmitButton } from "@/components/forms";
import { GoogleButton, googleError, OrDivider } from "@/components/GoogleButton";
import { Card, Notice } from "@/components/ui";
import { safeNext } from "@/lib/forms";
import { getCurrentUser } from "@/server/auth";
import { showGoogleButton } from "@/server/google";
import { getUserWithHash } from "@/server/repo";

export const metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next);
  const error = googleError(sp.error);
  if (await getCurrentUser()) redirect(next);
  const demo = process.env.NODE_ENV !== "production" && !!(await getUserWithHash("aarav@demo.test"));

  return (
    <div className="mx-auto max-w-sm py-6">
      <h1 className="text-3xl font-extrabold tracking-tight">Welcome back</h1>
      <p className="mt-1 text-muted">Log in to post today&apos;s proof.</p>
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
        <ActionForm action={login}>
          <input type="hidden" name="next" value={next} />
          <div>
            <label className="label" htmlFor="email">Email</label>
            <input id="email" name="email" type="email" required autoComplete="email" className="input" />
          </div>
          <div>
            <label className="label" htmlFor="password">Password</label>
            <input id="password" name="password" type="password" required autoComplete="current-password" className="input" />
          </div>
          <SubmitButton className="w-full" pendingText="Logging in…">Log in</SubmitButton>
        </ActionForm>
      </Card>
      {demo && (
        <div className="mt-4">
          <Notice tone="neutral">
            Demo data is loaded. Log in as <b>aarav@demo.test</b>, <b>meera@demo.test</b>, <b>kabir@demo.test</b> or{" "}
            <b>zoya@demo.test</b> with password <b>demo1234</b>.
          </Notice>
        </div>
      )}
      <p className="mt-4 text-center text-sm text-muted">
        New here? <Link href={`/signup?next=${encodeURIComponent(next)}`} className="font-medium text-accent hover:underline">Create an account</Link>
      </p>
    </div>
  );
}

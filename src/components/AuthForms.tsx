"use client";

// Log-in and sign-up forms. They read ?next= and ?error= in the browser, so the pages around them can be
// prebuilt (static) and load instantly.

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { login, signup } from "@/actions/auth";
import { safeNext } from "@/lib/forms";
import { ActionForm, SubmitButton } from "./forms";
import { GoogleButton, googleError, OrDivider } from "./GoogleButton";
import { Card, Notice } from "./ui";

function useAuthParams() {
  const sp = useSearchParams();
  return { next: safeNext(sp.get("next")), error: googleError(sp.get("error") ?? undefined) };
}

function GoogleBlock({ show, next, error }: { show: boolean; next: string; error?: string }) {
  return (
    <>
      {error && (
        <div className="mb-4">
          <Notice tone="bad">{error}</Notice>
        </div>
      )}
      {show && (
        <>
          <GoogleButton next={next} />
          <OrDivider />
        </>
      )}
    </>
  );
}

export function LoginForm({ google }: { google: boolean }) {
  const { next, error } = useAuthParams();
  return (
    <>
      <Card className="mt-6">
        <GoogleBlock show={google} next={next} error={error} />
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
      <p className="mt-4 text-center text-sm text-muted">
        New here? <Link href={`/signup?next=${encodeURIComponent(next)}`} className="font-bold text-accent hover:underline">Create an account</Link>
      </p>
    </>
  );
}

export function SignupForm({ google }: { google: boolean }) {
  const { next, error } = useAuthParams();
  return (
    <>
      <p className="mt-1 text-muted">{next.startsWith("/join/") ? "Sign up to join your friends' bet." : "It takes 20 seconds."}</p>
      <Card className="mt-6">
        <GoogleBlock show={google} next={next} error={error} />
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
        Already have an account? <Link href={`/login?next=${encodeURIComponent(next)}`} className="font-bold text-accent hover:underline">Log in</Link>
      </p>
    </>
  );
}

/** Same footprint as the form, shown for the instant before the browser reads the URL. */
export function AuthFormPlaceholder() {
  return <div className="clay mt-6 h-80 animate-pulse" aria-hidden />;
}

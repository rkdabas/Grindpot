import { GoogleLink } from "./GoogleLink";

const ERRORS: Record<string, string> = {
  google_setup: "Google sign-in isn't set up yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET (see the README), then restart the app.",
  google_cancelled: "Google sign-in was cancelled.",
  google_failed: "Google sign-in didn't work. Please try again.",
  google_unverified: "Your Google email isn't verified, so we can't use it to sign you in.",
};

export const googleError = (code: string | undefined) => (code ? ERRORS[code] : undefined);

/** "Continue with Google": a link to the server route that starts the sign-in, with instant feedback on click. */
export function GoogleButton({ next }: { next: string }) {
  return <GoogleLink href={`/auth/google?next=${encodeURIComponent(next)}`} />;
}

export function OrDivider() {
  return (
    <div className="my-4 flex items-center gap-3 text-xs font-semibold text-muted">
      <span className="h-px flex-1 bg-border" />
      or with email
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}

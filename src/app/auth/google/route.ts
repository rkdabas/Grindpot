import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { safeNext } from "@/lib/forms";
import { authorizeUrl, googleConfig, newPkce, redirectUri } from "@/server/google";

/** Step 1: send the browser to Google's account chooser. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const next = safeNext(url.searchParams.get("next"));
  const cfg = googleConfig();
  if (!cfg) redirect(`/login?error=google_setup&next=${encodeURIComponent(next)}`);

  const { verifier, challenge, state } = newPkce();
  (await cookies()).set("gp_oauth", JSON.stringify({ state, verifier, next }), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.COOKIE_SECURE !== "0",
    path: "/auth/google",
    maxAge: 600,
  });
  redirect(authorizeUrl(cfg.clientId, redirectUri(url.origin), state, challenge));
}

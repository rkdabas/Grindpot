import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { safeNext } from "@/lib/forms";
import { createSession } from "@/server/auth";
import { exchangeCode, googleConfig, redirectUri, type GoogleProfile } from "@/server/google";
import { createUser, getUserByGoogleSub, getUserWithHash, linkGoogle } from "@/server/repo";

/** Step 2: Google sends the browser back here with a one-time code. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const store = await cookies();
  const raw = store.get("gp_oauth")?.value;
  store.delete({ name: "gp_oauth", path: "/auth/google" });

  let saved: { state: string; verifier: string; next: string } | null = null;
  try {
    saved = raw ? JSON.parse(raw) : null;
  } catch {
    saved = null;
  }
  const code = url.searchParams.get("code");
  if (!googleConfig() || !saved || !code || url.searchParams.get("state") !== saved.state) {
    redirect(`/login?error=${url.searchParams.get("error") === "access_denied" ? "google_cancelled" : "google_failed"}`);
  }

  let profile: GoogleProfile;
  try {
    profile = await exchangeCode(code, saved.verifier, redirectUri(url.origin));
  } catch (err) {
    console.error("[google]", err);
    redirect("/login?error=google_failed");
  }

  // Same Google account → same user. Otherwise link to an existing account with the same (verified) email, or create one.
  let userId = (await getUserByGoogleSub(profile.sub))?.id;
  if (!userId) {
    if (!profile.emailVerified) redirect("/login?error=google_unverified");
    const existing = await getUserWithHash(profile.email);
    if (existing) {
      await linkGoogle(existing.id, profile.sub, profile.picture);
      userId = existing.id;
    } else {
      userId = await createUser(profile.name, profile.email, "", { sub: profile.sub, picture: profile.picture });
    }
  }
  await createSession(userId);
  redirect(safeNext(saved.next));
}

// "Continue with Google": the OAuth 2.0 authorization-code flow with PKCE, no library needed.
// Setup: Google Cloud Console → APIs & Services → Credentials → OAuth client ID (Web application),
// authorised redirect URI = <APP_URL>/auth/google/callback. Then set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.

import { createHash, randomBytes } from "node:crypto";

export const googleConfig = () =>
  process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
    ? { clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET }
    : null;

/** Show the button when it's configured, and in development (where clicking it explains the setup). */
export const showGoogleButton = () => !!googleConfig() || process.env.NODE_ENV !== "production";

export const redirectUri = (origin: string) => `${(process.env.APP_URL ?? origin).replace(/\/+$/, "")}/auth/google/callback`;

export function newPkce() {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge, state: randomBytes(16).toString("base64url") };
}

export function authorizeUrl(clientId: string, redirect: string, state: string, challenge: string) {
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  u.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirect,
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return u.toString();
}

export interface GoogleProfile {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string;
  picture: string | null;
}

/**
 * Swaps the code for tokens and reads the ID token. The token comes straight from Google's token endpoint
 * over TLS, so (per OpenID Connect Core 3.1.3.7) its claims are checked instead of its signature.
 */
export async function exchangeCode(code: string, verifier: string, redirect: string): Promise<GoogleProfile> {
  const cfg = googleConfig()!;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: redirect,
      grant_type: "authorization_code",
      code_verifier: verifier,
    }),
  });
  const json = (await res.json().catch(() => ({}))) as { id_token?: string; error?: string };
  if (!res.ok || !json.id_token) throw new Error(`Google token exchange failed: ${json.error ?? res.status}`);

  const claims = JSON.parse(Buffer.from(json.id_token.split(".")[1], "base64url").toString("utf8")) as Record<string, unknown>;
  if (claims.iss !== "https://accounts.google.com" && claims.iss !== "accounts.google.com") throw new Error("Unexpected token issuer");
  if (claims.aud !== cfg.clientId) throw new Error("Token was issued for another app");
  if (typeof claims.exp !== "number" || claims.exp * 1000 < Date.now()) throw new Error("Token expired");
  if (typeof claims.sub !== "string" || typeof claims.email !== "string") throw new Error("Token is missing the account id or email");

  return {
    sub: claims.sub,
    email: claims.email.toLowerCase(),
    emailVerified: claims.email_verified === true,
    name: typeof claims.name === "string" && claims.name.trim() ? claims.name.trim().slice(0, 40) : claims.email.split("@")[0],
    picture: typeof claims.picture === "string" ? claims.picture : null,
  };
}

/**
 * lib/customers/oauth-cookies.ts — SERVER-ONLY. The two short-lived cookies
 * the social sign-in flow needs, and the rule for where a sign-in may land.
 *
 *   pt_oauth   the in-flight transaction (state, nonce, PKCE verifier, next)
 *              between leaving for the provider and coming back. 10 minutes.
 *   pt_signup  the token for a pending signup, between a first social sign-in
 *              and the completed registration form. 30 minutes.
 *
 * Both are httpOnly and SameSite=Lax: Google returns with a top-level GET,
 * which a Lax cookie is sent on.
 */

import "server-only";
import { cookies } from "next/headers";
import { IS_PRODUCTION } from "@/lib/admin/config";
import type { OAuthProvider, OAuthTransaction } from "./oauth";

const TX_COOKIE = IS_PRODUCTION ? "__Host-pt_oauth" : "pt_oauth";
const PENDING_COOKIE = IS_PRODUCTION ? "__Host-pt_signup" : "pt_signup";

const TX_MAX_AGE = 10 * 60;
const PENDING_MAX_AGE = 30 * 60;

/**
 * Where every sign-in lands — email sign-in, account creation, Google, and
 * finishing a Google sign-up — wherever it was started (owner decision
 * 2026-12-12). An empty cart there shows the "return to shop" notice.
 */
export const AFTER_SIGN_IN = "/checkout";

/** Only ever send people back into this site's own storefront pages. */
export function safeNext(value: string | null | undefined): string {
  return typeof value === "string" &&
    /^\/(checkout|account|cart)(\/|$|\?)/.test(value) &&
    !/[\\\s]/.test(value)
    ? value
    : "/account";
}

const TX_OPTIONS = {
  httpOnly: true,
  secure: IS_PRODUCTION,
  sameSite: "lax",
  path: "/",
} as const;

export async function writeTransaction(transaction: OAuthTransaction): Promise<void> {
  (await cookies()).set(
    TX_COOKIE,
    Buffer.from(JSON.stringify(transaction)).toString("base64url"),
    { ...TX_OPTIONS, maxAge: TX_MAX_AGE }
  );
}

/** Read the transaction and clear it: a transaction is good for one return. */
export async function takeTransaction(provider: OAuthProvider): Promise<OAuthTransaction | null> {
  const jar = await cookies();
  const raw = jar.get(TX_COOKIE)?.value;
  jar.set(TX_COOKIE, "", { ...TX_OPTIONS, maxAge: 0 });
  if (!raw || raw.length > 2000) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as Partial<OAuthTransaction>;
    if (
      parsed.provider !== provider ||
      typeof parsed.state !== "string" ||
      typeof parsed.nonce !== "string" ||
      typeof parsed.verifier !== "string"
    ) {
      return null;
    }
    return {
      provider,
      state: parsed.state,
      nonce: parsed.nonce,
      verifier: parsed.verifier,
      next: safeNext(parsed.next),
    };
  } catch {
    return null;
  }
}

const PENDING_OPTIONS = {
  httpOnly: true,
  secure: IS_PRODUCTION,
  sameSite: "lax",
  path: "/",
} as const;

export async function writePendingToken(token: string): Promise<void> {
  (await cookies()).set(PENDING_COOKIE, token, { ...PENDING_OPTIONS, maxAge: PENDING_MAX_AGE });
}

export async function readPendingToken(): Promise<string | null> {
  return (await cookies()).get(PENDING_COOKIE)?.value ?? null;
}

export async function clearPendingToken(): Promise<void> {
  (await cookies()).set(PENDING_COOKIE, "", { ...PENDING_OPTIONS, maxAge: 0 });
}

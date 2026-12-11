/**
 * GET /api/auth/google/callback — Google sends the browser back here.
 *
 * Order matters:
 *   1. The `state` must match the transaction cookie this browser was given
 *      at /start. No match, no sign-in — this is what stops a forged return.
 *   2. The code is exchanged and the ID token verified (lib/customers/oauth).
 *   3. Only then is the person resolved to a customer:
 *        - known identity, or a verified email matching an account → signed in
 *        - new person → a pending signup, and on to /account/complete for the
 *          Business Type and the Research Use Confirmation every account needs
 *
 * Every failure lands on /account with a short error code naming the stage
 * that failed (signin_cookie, signin_state, signin_client, signin_exchange,
 * signin_verify, signin_error); the details go to the server log, never into
 * the URL.
 */

import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { AdminConfigError } from "@/lib/admin/config";
import { rateLimit } from "@/lib/admin/rate-limit";
import { requestMeta } from "@/lib/admin/session";
import {
  completeAuthorization,
  isOAuthProvider,
  OAuthError,
  providerConfigured,
  siteOrigin,
} from "@/lib/customers/oauth";
import {
  AFTER_SIGN_IN,
  takeTransaction,
  writePendingToken,
} from "@/lib/customers/oauth-cookies";
import { startCustomerSession } from "@/lib/customers/session";
import { resolveSocialSignIn } from "@/lib/customers/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function sameString(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

async function handle(provider: string, fields: URLSearchParams): Promise<NextResponse> {
  const go = (path: string) => NextResponse.redirect(`${siteOrigin()}${path}`, 303);
  const fail = (code: string) => go(`/account?error=${code}`);
  const field = (name: string): string => fields.get(name) ?? "";

  if (!isOAuthProvider(provider)) return new NextResponse("Not found", { status: 404 });
  if (!providerConfigured(provider)) return fail("provider_unavailable");

  const { ip } = await requestMeta();
  if (!rateLimit(`oauth-callback:${ip ?? "unknown"}`, 30, 10 * 60 * 1000).allowed) {
    return fail("rate_limited");
  }

  // Always consume the transaction, whatever came back.
  const transaction = await takeTransaction(provider);

  // The person pressed Cancel at the provider.
  if (field("error")) return fail("cancelled");

  const code = field("code");
  const state = field("state");
  // No transaction cookie: the sign-in was started on another host or in
  // another browser, cookies are blocked, or it sat for over ten minutes.
  if (!transaction) return fail("signin_cookie");
  if (!code || !state || !sameString(state, transaction.state)) return fail("signin_state");

  try {
    const profile = await completeAuthorization(transaction, code);
    // Every sign-in lands on checkout — including one begun before that rule.
    const result = resolveSocialSignIn(profile, AFTER_SIGN_IN);

    if (result.kind === "customer") {
      await startCustomerSession(result.customer.id);
      return go(AFTER_SIGN_IN);
    }
    if (result.kind === "pending") {
      await writePendingToken(result.token);
      return go("/account/complete");
    }
    return fail(result.reason);
  } catch (err) {
    if (err instanceof AdminConfigError) return fail("unavailable");
    console.error(`[auth] ${provider} sign-in failed`, err);
    return fail(err instanceof OAuthError ? `signin_${err.code}` : "signin_error");
  }
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ provider: string }> }
) {
  const { provider } = await params;
  return handle(provider, new URL(request.url).searchParams);
}

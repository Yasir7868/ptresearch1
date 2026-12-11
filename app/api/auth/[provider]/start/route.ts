/**
 * GET /api/auth/google/start?next=/checkout — begin a Google sign-in.
 *
 * Stores the transaction (state, nonce, PKCE verifier, where to land) in a
 * short-lived httpOnly cookie and sends the browser to the provider. Nothing
 * is trusted yet; that happens in the callback.
 *
 * The provider returns to SITE_URL's host, and the cookie is host-only — so a
 * sign-in begun on another host name that serves this site (www.) is first
 * bounced to the canonical one, or the cookie would be missing on return.
 */

import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/admin/rate-limit";
import { requestMeta } from "@/lib/admin/session";
import {
  beginAuthorization,
  isOAuthProvider,
  providerConfigured,
  siteOrigin,
} from "@/lib/customers/oauth";
import { AFTER_SIGN_IN, writeTransaction } from "@/lib/customers/oauth-cookies";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ provider: string }> }
) {
  const { provider } = await params;
  const back = (error: string) =>
    NextResponse.redirect(`${siteOrigin()}/account?error=${error}`, 302);

  if (!isOAuthProvider(provider)) return new NextResponse("Not found", { status: 404 });
  if (!providerConfigured(provider)) return back("provider_unavailable");

  const { ip } = await requestMeta();
  if (!rateLimit(`oauth-start:${ip ?? "unknown"}`, 30, 10 * 60 * 1000).allowed) {
    return back("rate_limited");
  }

  const query = new URL(request.url).searchParams;
  // Every sign-in lands on checkout, whatever page started it.
  const next = AFTER_SIGN_IN;

  const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "")
    .split(",")[0]!
    .trim()
    .toLowerCase();
  // `canonical=1` marks a request that has already been bounced once, so a
  // proxy that rewrites the Host header can never cause a redirect loop.
  if (host && host !== new URL(siteOrigin()).host && !query.has("canonical")) {
    return NextResponse.redirect(
      `${siteOrigin()}/api/auth/${provider}/start?next=${encodeURIComponent(next)}&canonical=1`,
      302
    );
  }
  const { url, transaction } = beginAuthorization(provider, next);
  await writeTransaction(transaction);
  return NextResponse.redirect(url, 302);
}

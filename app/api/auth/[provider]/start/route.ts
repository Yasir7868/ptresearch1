/**
 * GET /api/auth/google/start?next=/checkout — begin a Google sign-in.
 *
 * Stores the transaction (state, nonce, PKCE verifier, where to land) in a
 * short-lived httpOnly cookie and sends the browser to the provider. Nothing
 * is trusted yet; that happens in the callback.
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
import { safeNext, writeTransaction } from "@/lib/customers/oauth-cookies";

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

  const next = safeNext(new URL(request.url).searchParams.get("next"));
  const { url, transaction } = beginAuthorization(provider, next);
  await writeTransaction(transaction);
  return NextResponse.redirect(url, 302);
}

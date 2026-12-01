/**
 * lib/customers/oauth.ts — SERVER-ONLY. "Sign in with Google" for customer
 * accounts: OpenID Connect authorization-code flow,
 * written against node:crypto and fetch so there is no auth library to keep
 * patched.
 *
 * What each sign-in proves, and how:
 *   1. /api/auth/<provider>/start sends the browser to the provider with a
 *      random `state` and `nonce` and a PKCE challenge, and keeps
 *      them in a short-lived httpOnly cookie.
 *   2. The provider sends the browser back with a one-time `code`. The
 *      callback checks `state` against the cookie (so the response belongs to
 *      a sign-in THIS browser started), then exchanges the code for an ID
 *      token directly with the provider, authenticating with the client
 *      secret.
 *   3. The ID token is verified here: RS256 signature against the provider's
 *      published keys, issuer, audience (our client id), expiry, and the
 *      `nonce` from step 1. Only then is its `sub` (the provider's stable id
 *      for the person) and email trusted.
 *
 * Google is the only provider. It is offered only when its credentials are
 * configured, so a deployment without them simply shows no button.
 *
 * Environment (server-only):
 *   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
 *
 * Redirect URI to register with Google:
 *   <SITE_URL>/api/auth/google/callback
 */

import "server-only";
import {
  createHash,
  createPublicKey,
  createVerify,
  randomBytes,
  type JsonWebKey,
} from "node:crypto";
import { SITE_URL } from "@/lib/seo";

export const OAUTH_PROVIDERS = ["google"] as const;
export type OAuthProvider = (typeof OAUTH_PROVIDERS)[number];

export function isOAuthProvider(value: string): value is OAuthProvider {
  return (OAUTH_PROVIDERS as readonly string[]).includes(value);
}

/** Something went wrong that is safe to log but not to show verbatim. */
export class OAuthError extends Error {
  /**
   * Which stage failed — safe to put in a URL (it says nothing about the
   * person or the secret):
   *   client    Google rejected our client id / secret
   *   exchange  the one-time code was refused (expired, reused, wrong redirect)
   *   verify    the ID token did not check out
   */
  readonly code: "client" | "exchange" | "verify";
  constructor(message: string, code: "client" | "exchange" | "verify" = "verify") {
    super(message);
    this.name = "OAuthError";
    this.code = code;
  }
}

function env(name: string): string | null {
  const value = process.env[name]?.trim();
  return value ? value : null;
}

/** The public origin, fixed server-side. Never derived from the request. */
export function siteOrigin(): string {
  return (env("SITE_URL") ?? SITE_URL).replace(/\/+$/, "");
}

export function redirectUri(provider: OAuthProvider): string {
  return `${siteOrigin()}/api/auth/${provider}/callback`;
}

interface Endpoints {
  issuer: string;
  authorize: string;
  token: string;
  jwks: string;
}

const ENDPOINTS: Record<OAuthProvider, Endpoints> = {
  google: {
    issuer: "https://accounts.google.com",
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    jwks: "https://www.googleapis.com/oauth2/v3/certs",
  },
};

/**
 * The provider's endpoints. For local testing a stand-in issuer can be
 * substituted (OAUTH_TEST_ISSUER_<PROVIDER>) so the flow can be exercised end
 * to end without real credentials. It is honored ONLY for a loopback address
 * (http://127.0.0.1 or http://localhost): a deployed site can never be
 * pointed at another host's "provider" this way.
 */
function endpoints(provider: OAuthProvider): Endpoints {
  const base = env(`OAUTH_TEST_ISSUER_${provider.toUpperCase()}`)?.replace(/\/+$/, "");
  if (base) {
    let loopback = false;
    try {
      const { protocol, hostname } = new URL(base);
      loopback = protocol === "http:" && (hostname === "127.0.0.1" || hostname === "localhost");
    } catch {
      loopback = false;
    }
    if (loopback) {
      return {
        issuer: base,
        authorize: `${base}/authorize`,
        token: `${base}/token`,
        jwks: `${base}/jwks`,
      };
    }
  }
  return ENDPOINTS[provider];
}

const CREDENTIALS: Record<OAuthProvider, { id: string; secret: string }> = {
  google: { id: "GOOGLE_CLIENT_ID", secret: "GOOGLE_CLIENT_SECRET" },
};

function clientId(provider: OAuthProvider): string | null {
  return env(CREDENTIALS[provider].id);
}

function clientSecret(provider: OAuthProvider): string | null {
  return env(CREDENTIALS[provider].secret);
}

/** True when the provider has everything it needs to complete a sign-in. */
export function providerConfigured(provider: OAuthProvider): boolean {
  return Boolean(clientId(provider) && clientSecret(provider));
}

/** Which sign-in buttons to show. Safe to pass to the browser. */
export function configuredProviders(): Record<OAuthProvider, boolean> {
  return { google: providerConfigured("google") };
}

// ---------------------------------------------------------------------------
// Step 1 — the authorization request
// ---------------------------------------------------------------------------

/** What the browser keeps (httpOnly) between leaving and coming back. */
export interface OAuthTransaction {
  provider: OAuthProvider;
  state: string;
  nonce: string;
  /** PKCE verifier. */
  verifier: string;
  /** Where to land after signing in; validated again on return. */
  next: string;
}

function token(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function beginAuthorization(
  provider: OAuthProvider,
  next: string
): { url: string; transaction: OAuthTransaction } {
  const id = clientId(provider);
  if (!id || !providerConfigured(provider)) {
    throw new OAuthError(`${provider} sign-in is not configured`);
  }

  const transaction: OAuthTransaction = {
    provider,
    state: token(),
    nonce: token(),
    verifier: token(48),
    next,
  };

  const url = new URL(endpoints(provider).authorize);
  url.searchParams.set("client_id", id);
  url.searchParams.set("redirect_uri", redirectUri(provider));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("state", transaction.state);
  url.searchParams.set("nonce", transaction.nonce);

  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set(
    "code_challenge",
    createHash("sha256").update(transaction.verifier).digest("base64url")
  );
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("prompt", "select_account");

  return { url: url.toString(), transaction };
}

// ---------------------------------------------------------------------------
// Step 2 — exchange the code
// ---------------------------------------------------------------------------

async function exchangeCode(
  provider: OAuthProvider,
  code: string,
  verifier: string
): Promise<string> {
  const id = clientId(provider)!;
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri(provider),
    client_id: id,
    client_secret: clientSecret(provider)!,
    code_verifier: verifier,
  });

  const res = await fetch(endpoints(provider).token, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body,
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  const json = (await res.json().catch(() => null)) as { id_token?: unknown; error?: unknown } | null;
  if (!res.ok || !json || typeof json.id_token !== "string") {
    throw new OAuthError(
      `${provider} token exchange failed (${res.status}${json?.error ? `: ${String(json.error)}` : ""})`,
      json?.error === "invalid_client" || json?.error === "unauthorized_client" ? "client" : "exchange"
    );
  }
  return json.id_token;
}

// ---------------------------------------------------------------------------
// Step 3 — verify the ID token
// ---------------------------------------------------------------------------

interface Jwk extends JsonWebKey {
  kid?: string;
  alg?: string;
}

const jwksCache = new Map<string, { keys: Jwk[]; fetchedAt: number }>();
const JWKS_TTL_MS = 60 * 60 * 1000;

async function signingKeys(url: string, forceRefresh: boolean): Promise<Jwk[]> {
  const cached = jwksCache.get(url);
  if (cached && !forceRefresh && Date.now() - cached.fetchedAt < JWKS_TTL_MS) return cached.keys;
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
  const json = (await res.json().catch(() => null)) as { keys?: Jwk[] } | null;
  if (!res.ok || !json || !Array.isArray(json.keys)) {
    throw new OAuthError(`could not load signing keys (${res.status})`);
  }
  jwksCache.set(url, { keys: json.keys, fetchedAt: Date.now() });
  return json.keys;
}

function decodeSegment<T>(segment: string): T {
  try {
    return JSON.parse(Buffer.from(segment, "base64url").toString("utf8")) as T;
  } catch {
    throw new OAuthError("malformed ID token");
  }
}

interface IdTokenClaims {
  iss?: string;
  aud?: string | string[];
  exp?: number;
  sub?: string;
  nonce?: string;
  email?: string;
  email_verified?: boolean | string;
  given_name?: string;
  family_name?: string;
}

async function verifyIdToken(
  provider: OAuthProvider,
  idToken: string,
  nonce: string
): Promise<IdTokenClaims> {
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new OAuthError("malformed ID token");
  const [headerB64, payloadB64, signatureB64] = parts as [string, string, string];

  const header = decodeSegment<{ alg?: string; kid?: string }>(headerB64);
  // Pin the algorithm: Google signs ID tokens with RS256. Anything
  // else ("none", an HMAC keyed with a public key) is refused outright.
  if (header.alg !== "RS256" || !header.kid) throw new OAuthError("unexpected ID token algorithm");

  const { jwks, issuer } = endpoints(provider);
  let jwk = (await signingKeys(jwks, false)).find((k) => k.kid === header.kid);
  // Providers rotate keys; an unknown kid earns one fresh fetch.
  if (!jwk) jwk = (await signingKeys(jwks, true)).find((k) => k.kid === header.kid);
  if (!jwk || jwk.kty !== "RSA") throw new OAuthError("ID token signed with an unknown key");

  const valid = createVerify("RSA-SHA256")
    .update(`${headerB64}.${payloadB64}`)
    .verify(createPublicKey({ key: jwk, format: "jwk" }), Buffer.from(signatureB64, "base64url"));
  if (!valid) throw new OAuthError("ID token signature is not valid");

  const claims = decodeSegment<IdTokenClaims>(payloadB64);
  const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  // Google documents both forms of its issuer.
  const issuers = [issuer, issuer.replace(/^https:\/\//, "")];

  if (!claims.iss || !issuers.includes(claims.iss)) throw new OAuthError("ID token has the wrong issuer");
  if (!audience.includes(clientId(provider)!)) throw new OAuthError("ID token is for another client");
  if (typeof claims.exp !== "number" || claims.exp * 1000 <= Date.now() - 60_000) {
    throw new OAuthError("ID token has expired");
  }
  if (!claims.nonce || claims.nonce !== nonce) throw new OAuthError("ID token nonce does not match");
  if (!claims.sub) throw new OAuthError("ID token has no subject");
  return claims;
}

// ---------------------------------------------------------------------------
// The whole return leg
// ---------------------------------------------------------------------------

/** A verified person, as the provider describes them. */
export interface OAuthProfile {
  provider: OAuthProvider;
  /** The provider's stable id for this person — the join key, never the email. */
  subject: string;
  email: string | null;
  /** True only when the provider vouches that the person controls the email. */
  emailVerified: boolean;
  firstName: string;
  lastName: string;
}

function clean(value: unknown, max = 80): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/** Exchange the code and verify the result. */
export async function completeAuthorization(
  transaction: OAuthTransaction,
  code: string
): Promise<OAuthProfile> {
  const idToken = await exchangeCode(transaction.provider, code, transaction.verifier);
  const claims = await verifyIdToken(transaction.provider, idToken, transaction.nonce);

  const email = clean(claims.email, 200).toLowerCase() || null;
  return {
    provider: transaction.provider,
    subject: claims.sub!,
    email,
    emailVerified: claims.email_verified === true || claims.email_verified === "true",
    firstName: clean(claims.given_name),
    lastName: clean(claims.family_name),
  };
}

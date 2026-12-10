/**
 * lib/luqra/config.ts — SERVER-ONLY. Environment for the Luqra payment gateway.
 *
 * Luqra's gateway is a white-labelled NMI gateway, so there are two keys with
 * very different jobs (merchant panel → Settings → Security Keys):
 *
 *   LUQRA_SECURITY_KEY       PRIVATE. Authorizes charges. Read here and
 *                            nowhere else; never reaches the browser.
 *   LUQRA_TOKENIZATION_KEY   PUBLIC by design. Only works with Collect.js and
 *                            is visible in the page source. It is still read
 *                            here (not NEXT_PUBLIC_) so it is runtime
 *                            environment, not baked into the build.
 *
 * Luqra is the site's only card processor. Without both keys the checkout
 * says payment is not available and no route pretends to take money, which
 * keeps preview deploys honest.
 */

import "server-only";

const DEFAULT_GATEWAY_ORIGIN = "https://luqra.transactiongateway.com";

/** The gateway origin, without a trailing slash. */
export function luqraGatewayOrigin(): string {
  return (process.env.LUQRA_GATEWAY_URL || DEFAULT_GATEWAY_ORIGIN).replace(/\/+$/, "");
}

/** True when both Luqra keys are present. */
export function luqraConfigured(): boolean {
  return Boolean(process.env.LUQRA_SECURITY_KEY && process.env.LUQRA_TOKENIZATION_KEY);
}

/** The private API key. Throws when missing — check `luqraConfigured()` first. */
export function luqraSecurityKey(): string {
  const key = process.env.LUQRA_SECURITY_KEY;
  if (!key) throw new Error("LUQRA_SECURITY_KEY is not set");
  return key;
}

/** What the browser needs to mount the card fields. Nothing here is secret. */
export function luqraBrowserConfig(): { tokenizationKey: string; scriptUrl: string } {
  const tokenizationKey = process.env.LUQRA_TOKENIZATION_KEY;
  if (!tokenizationKey) throw new Error("LUQRA_TOKENIZATION_KEY is not set");
  return { tokenizationKey, scriptUrl: `${luqraGatewayOrigin()}/token/Collect.js` };
}

/**
 * `LUQRA_TEST_MODE=true` sends `test_mode=enabled` with every sale: the
 * gateway approves its published test cards and moves no money, without the
 * whole merchant account being switched into test mode. Leave unset in
 * production.
 */
export function luqraTestMode(): boolean {
  return process.env.LUQRA_TEST_MODE === "true";
}

/** Signing key for webhooks (merchant panel → Settings → Webhooks). Optional. */
export function luqraWebhookSigningKey(): string | null {
  return process.env.LUQRA_WEBHOOK_SIGNING_KEY || null;
}

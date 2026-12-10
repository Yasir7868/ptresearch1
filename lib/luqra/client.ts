/**
 * lib/luqra/client.ts — SERVER-ONLY. The Luqra (NMI) Payment API.
 *
 * One call matters here: a `sale` against a one-time payment token that
 * Collect.js minted in the customer's browser. Card number, expiry and CVV
 * never reach this server — only the token does.
 *
 * The API is form-encoded both ways: POST fields to /api/transact.php, get a
 * query string back (`response=1&responsetext=SUCCESS&transactionid=…`).
 * `response` is 1 approved, 2 declined, 3 error.
 *
 * MONEY UNITS. This repo counts in integer minor units (cents); the gateway
 * takes a decimal string ("257.00"). `toMajorString` converts on the way out
 * and `majorStringToMinor` on the way back in (webhooks).
 */

import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { luqraGatewayOrigin, luqraSecurityKey, luqraTestMode } from "./config";

/** 4400 -> "44.00". The gateway's amounts are decimal strings. */
export function toMajorString(minor: number, minorUnit = 2): string {
  const sign = minor < 0 ? "-" : "";
  const digits = Math.abs(Math.round(minor)).toString().padStart(minorUnit + 1, "0");
  if (minorUnit === 0) return `${sign}${digits}`;
  return `${sign}${digits.slice(0, -minorUnit)}.${digits.slice(-minorUnit)}`;
}

/** Prefix on `orders.checkout_session_id` for a Luqra transaction. */
export const LUQRA_SESSION_PREFIX = "luqra_";

export function luqraSessionId(transactionId: string): string {
  return `${LUQRA_SESSION_PREFIX}${transactionId}`;
}

export interface LuqraSaleInput {
  /** One-time token from Collect.js. */
  paymentToken: string;
  amountMinor: number;
  currencyMinorUnit: number;
  /** Shown as the Order ID in the Luqra merchant panel. */
  orderNumber: string;
  description?: string | undefined;
  ipAddress?: string | undefined;
  buyer: {
    email: string;
    firstName: string;
    lastName: string;
    phone?: string | undefined;
    company?: string | undefined;
    address1: string;
    address2?: string | undefined;
    city: string;
    state: string;
    postcode: string;
    country?: string | undefined;
  };
}

export type LuqraSaleOutcome = "approved" | "declined" | "error";

export interface LuqraSaleResult {
  outcome: LuqraSaleOutcome;
  transactionId: string | null;
  /** The gateway's own wording. Staff-facing; not written for customers. */
  responseText: string;
  responseCode: string | null;
  authCode: string | null;
  avsResponse: string | null;
  cvvResponse: string | null;
  /** The response as received. Contains no card data and no key. */
  raw: string;
}

/**
 * The request never got a definite answer (network failure, timeout, a body
 * that is not a gateway response). The charge MAY have gone through, so the
 * caller must not treat this like a decline.
 */
export class LuqraUnknownOutcomeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LuqraUnknownOutcomeError";
  }
}

const SALE_TIMEOUT_MS = 30_000;

export async function luqraSale(input: LuqraSaleInput): Promise<LuqraSaleResult> {
  const { buyer } = input;
  const country = buyer.country ?? "US";

  const fields: Record<string, string | undefined> = {
    security_key: luqraSecurityKey(),
    type: "sale",
    amount: toMajorString(input.amountMinor, input.currencyMinorUnit),
    currency: "USD",
    payment_token: input.paymentToken,
    orderid: input.orderNumber,
    order_description: input.description,
    ipaddress: input.ipAddress,
    // Billing. The checkout collects one address; it is both.
    first_name: buyer.firstName,
    last_name: buyer.lastName,
    company: buyer.company,
    address1: buyer.address1,
    address2: buyer.address2,
    city: buyer.city,
    state: buyer.state,
    zip: buyer.postcode,
    country,
    phone: buyer.phone,
    email: buyer.email,
    // Shipping.
    shipping_firstname: buyer.firstName,
    shipping_lastname: buyer.lastName,
    shipping_company: buyer.company,
    shipping_address1: buyer.address1,
    shipping_address2: buyer.address2,
    shipping_city: buyer.city,
    shipping_state: buyer.state,
    shipping_zip: buyer.postcode,
    shipping_country: country,
    ...(luqraTestMode() ? { test_mode: "enabled" } : {}),
  };

  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined && value !== "") body.set(key, value);
  }

  let text: string;
  try {
    const res = await fetch(`${luqraGatewayOrigin()}/api/transact.php`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(SALE_TIMEOUT_MS),
    });
    text = await res.text();
  } catch (error) {
    throw new LuqraUnknownOutcomeError(
      `Luqra sale request did not complete: ${error instanceof Error ? error.message : "unknown error"}`
    );
  }

  const parsed = new URLSearchParams(text);
  const response = parsed.get("response");
  if (response !== "1" && response !== "2" && response !== "3") {
    throw new LuqraUnknownOutcomeError("Luqra sale returned an unrecognized response");
  }

  return {
    outcome: response === "1" ? "approved" : response === "2" ? "declined" : "error",
    transactionId: parsed.get("transactionid") || null,
    responseText: parsed.get("responsetext") ?? "",
    responseCode: parsed.get("response_code"),
    authCode: parsed.get("authcode") || null,
    avsResponse: parsed.get("avsresponse") || null,
    cvvResponse: parsed.get("cvvresponse") || null,
    raw: text,
  };
}

/** "54.04" -> 5404. Null when the string is not a plain decimal amount. */
export function majorStringToMinor(amount: string, minorUnit = 2): number | null {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(amount.trim());
  if (!match) return null;
  const fraction = (match[2] ?? "").padEnd(minorUnit, "0");
  if (fraction.length > minorUnit) return null;
  return Number(match[1]) * 10 ** minorUnit + Number(fraction || "0");
}

/**
 * Verify a webhook. The gateway sends `Webhook-Signature: t=<nonce>,s=<sig>`
 * where sig = hex(hmac_sha256(`${nonce}.${rawBody}`, signingKey)). The body
 * must be the exact bytes received — verify before parsing.
 */
export function verifyLuqraWebhook(input: {
  rawBody: string;
  signatureHeader: string | null;
  signingKey: string;
}): boolean {
  const match = /^t=(.*),s=(.*)$/.exec(input.signatureHeader ?? "");
  if (!match) return false;
  const [, nonce, signature] = match;

  const expected = createHmac("sha256", input.signingKey)
    .update(`${nonce}.${input.rawBody}`)
    .digest("hex");

  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from((signature ?? "").trim().toLowerCase(), "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

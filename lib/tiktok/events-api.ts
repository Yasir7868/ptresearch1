/**
 * lib/tiktok/events-api.ts — SERVER-ONLY. TikTok Events API (v1.3).
 *
 * Sends events straight from this server to TikTok, so a conversion is counted
 * even when the browser pixel is blocked or the tab is closed. Every event
 * carries an `event_id`; the pixel sends the same id for the same event and
 * TikTok counts the pair once.
 *
 * WHAT IS SENT ABOUT A PERSON. Email, phone, name, zip and our customer id are
 * SHA-256 hashed here before they leave. IP address, user agent and TikTok's
 * own `_ttp` / `ttclid` ids go as they are. Card data never reaches this
 * server, so it cannot be sent.
 *
 * WHAT IS SENT ABOUT AN ORDER. Value, currency, order number and, per line,
 * the SKU, quantity and unit price. Product NAMES are never sent.
 *
 * A failure here is logged and swallowed: tracking must never turn a paid
 * order into an error.
 */

import "server-only";
import { createHash } from "node:crypto";
import type { OrderRecord } from "@/lib/orders/store";
import {
  tiktokAccessToken,
  tiktokEventsApiConfigured,
  tiktokPixelId,
  tiktokTestEventCode,
} from "./config";

const ENDPOINT = "https://business-api.tiktok.com/open_api/v1.3/event/track/";
const TIMEOUT_MS = 8000;

/** What the request that caused the event tells us about the browser. */
export interface TikTokRequestContext {
  ip?: string | undefined;
  userAgent?: string | undefined;
  /** TikTok's `_ttp` browser-id cookie. */
  ttp?: string | undefined;
  /** TikTok's ad click id. */
  ttclid?: string | undefined;
  /** The page the event happened on. */
  pageUrl?: string | undefined;
}

/** Who the event is about, in the clear. Hashed before sending. */
export interface TikTokPerson {
  email?: string | undefined;
  phone?: string | undefined;
  firstName?: string | undefined;
  lastName?: string | undefined;
  postcode?: string | undefined;
  /** A stable id of ours for this person (the customer id). */
  externalId?: string | undefined;
}

export interface TikTokServerEvent {
  name: string;
  /** Shared with the browser pixel's `event_id` for deduplication. */
  eventId: string;
  /** Unix milliseconds. Defaults to now. */
  timeMs?: number | undefined;
  properties?: Record<string, unknown> | undefined;
  person?: TikTokPerson | undefined;
  context?: TikTokRequestContext | undefined;
}

/** Trim, lower-case, hash; undefined when there is nothing to hash. */
function hashed(value: string | undefined): string | undefined {
  const normalized = (value ?? "").trim().toLowerCase();
  return normalized ? createHash("sha256").update(normalized, "utf8").digest("hex") : undefined;
}

/** E.164 with the leading "+". A bare 10-digit number is taken as US. */
function e164(phone: string | undefined): string | undefined {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  return digits.length >= 7 ? `+${digits}` : undefined;
}

/** US zip: first five digits. Anything else: no spaces. */
function zip(postcode: string | undefined): string | undefined {
  const value = postcode?.replace(/\s/g, "");
  return value && /^\d{5}(-?\d{4})?$/.test(value) ? value.slice(0, 5) : value;
}

/** Undefined values are dropped by JSON.stringify. */
function userData(person: TikTokPerson = {}, context: TikTokRequestContext = {}) {
  return {
    email: hashed(person.email),
    phone: hashed(e164(person.phone)),
    first_name: hashed(person.firstName),
    last_name: hashed(person.lastName),
    zip_code: hashed(zip(person.postcode)),
    external_id: hashed(person.externalId),
    ip: context.ip,
    user_agent: context.userAgent,
    ttp: context.ttp,
    ttclid: context.ttclid,
  };
}

/**
 * Send events to TikTok. Never throws; returns whether TikTok accepted them.
 * A no-op (false) when the Events API is not configured.
 */
export async function sendTikTokEvents(events: TikTokServerEvent[]): Promise<boolean> {
  if (!tiktokEventsApiConfigured() || events.length === 0) return false;

  const names = events.map((event) => event.name).join(", ");
  const testCode = tiktokTestEventCode();
  const body = {
    event_source: "web",
    event_source_id: tiktokPixelId(),
    ...(testCode ? { test_event_code: testCode } : {}),
    data: events.map((event) => ({
      event: event.name,
      event_time: Math.floor((event.timeMs ?? Date.now()) / 1000),
      event_id: event.eventId,
      user: userData(event.person, event.context),
      ...(event.context?.pageUrl ? { page: { url: event.context.pageUrl } } : {}),
      ...(event.properties ? { properties: event.properties } : {}),
    })),
  };

  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Access-Token": tiktokAccessToken(),
      },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await response.text();
    // TikTok reports most refusals as HTTP 200 with a non-zero `code`.
    let code: unknown;
    try {
      code = (JSON.parse(text) as { code?: unknown }).code;
    } catch {
      code = undefined;
    }
    if (!response.ok || code !== 0) {
      console.error(
        `[tiktok] events api refused ${names}: ${response.status} ${text.slice(0, 500)}`
      );
      return false;
    }
    return true;
  } catch (error) {
    console.error(
      `[tiktok] events api unreachable for ${names}`,
      error instanceof Error ? error.message : error
    );
    return false;
  }
}

function toMajor(minor: number, minorUnit: number): number {
  return Number((minor / 10 ** minorUnit).toFixed(minorUnit));
}

/**
 * Report a paid order as a Purchase. Call it once the order is marked paid;
 * the event id is fixed per order and matches lib/tiktok/browser.ts.
 */
export async function sendTikTokPurchase(
  order: OrderRecord,
  context: TikTokRequestContext = {}
): Promise<boolean> {
  const unit = order.currencyMinorUnit;
  return sendTikTokEvents([
    {
      name: "Purchase",
      eventId: `purchase-${order.orderNumber}`,
      timeMs: order.paidAt ?? Date.now(),
      properties: {
        currency: order.currency.toUpperCase(),
        value: toMajor(order.amountPaidMinor ?? order.totalMinor, unit),
        order_id: order.orderNumber,
        content_type: "product",
        contents: order.items
          .filter((item) => item.sku)
          .map((item) => ({
            content_id: item.sku,
            content_type: "product",
            quantity: item.qty,
            price: toMajor(item.unitPriceMinor, unit),
          })),
      },
      person: {
        email: order.buyer.email,
        phone: order.buyer.phone,
        firstName: order.buyer.firstName,
        lastName: order.buyer.lastName,
        postcode: order.buyer.postcode,
        externalId: order.compliance?.customerId,
      },
      context,
    },
  ]);
}

const ID_PATTERN = /^[\w.-]{8,1000}$/;

/** Read what TikTok needs from the request that caused an event. */
export function tiktokContextFromRequest(request: Request): TikTokRequestContext {
  const header = (name: string) => request.headers.get(name)?.trim() || undefined;
  const cookie = (name: string): string | undefined => {
    const match = new RegExp(`(?:^|;\\s*)${name}=([^;]*)`).exec(request.headers.get("cookie") ?? "");
    // Both ids are plain URL-safe text; anything else is not TikTok's.
    return match && ID_PATTERN.test(match[1]!) ? match[1] : undefined;
  };
  const forwarded = header("x-forwarded-for")?.split(",")[0]?.trim() || header("x-real-ip");
  const referer = header("referer");
  return {
    ip: forwarded && /^[0-9a-fA-F.:]{3,45}$/.test(forwarded) ? forwarded : undefined,
    userAgent: header("user-agent")?.slice(0, 500),
    ttp: cookie("_ttp"),
    // The pixel stores the click id as "<ttclid>.<13-digit time first seen>".
    ttclid: cookie("ttclid")?.replace(/\.\d{13}$/, ""),
    pageUrl: referer && /^https?:\/\//.test(referer) ? referer.slice(0, 1000) : undefined,
  };
}

/** The click id on a landing URL, before the pixel has stored its cookie. */
export function ttclidFromUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const id = new URL(url).searchParams.get("ttclid");
    return id && ID_PATTERN.test(id) ? id : undefined;
  } catch {
    return undefined;
  }
}

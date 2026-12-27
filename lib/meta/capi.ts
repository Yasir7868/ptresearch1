/**
 * lib/meta/capi.ts — SERVER-ONLY. Meta Conversions API.
 *
 * Sends events straight from this server to Meta, so a conversion is counted
 * even when the browser pixel is blocked or the tab is closed. Every event
 * carries an `event_id`; the browser pixel sends the same id for the same
 * event and Meta counts the pair once.
 *
 * WHAT IS SENT ABOUT A PERSON. Email, phone, name, city, state, zip and
 * country are SHA-256 hashed here before they leave (Meta's required format).
 * IP address, user agent and Meta's own `_fbp` / `_fbc` cookies go as they
 * are. Card data never reaches this server, so it cannot be sent.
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
  metaCapiAccessToken,
  metaCapiConfigured,
  metaGraphVersion,
  metaPixelId,
  metaTestEventCode,
} from "./config";

const TIMEOUT_MS = 8000;

/** What the request that caused the event tells us about the browser. */
export interface MetaRequestContext {
  ip?: string | undefined;
  userAgent?: string | undefined;
  /** Meta's `_fbp` browser-id cookie. */
  fbp?: string | undefined;
  /** Meta's `_fbc` click-id cookie. */
  fbc?: string | undefined;
  /** The page the event happened on. */
  sourceUrl?: string | undefined;
}

/** Who the event is about, in the clear. Hashed before sending. */
export interface MetaPerson {
  email?: string | undefined;
  phone?: string | undefined;
  firstName?: string | undefined;
  lastName?: string | undefined;
  city?: string | undefined;
  state?: string | undefined;
  postcode?: string | undefined;
  country?: string | undefined;
  /** A stable id of ours for this person (the customer id). */
  externalId?: string | undefined;
}

export interface MetaServerEvent {
  name: string;
  /** Shared with the browser pixel's `eventID` for deduplication. */
  eventId: string;
  /** Unix milliseconds. Defaults to now. */
  timeMs?: number | undefined;
  customData?: Record<string, unknown> | undefined;
  person?: MetaPerson | undefined;
  context?: MetaRequestContext | undefined;
}

function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/** Hash a normalized value; undefined when there is nothing to hash. */
function hashed(value: string | undefined, normalize: (v: string) => string): string[] | undefined {
  const normalized = normalize((value ?? "").trim().toLowerCase());
  return normalized ? [sha256(normalized)] : undefined;
}

const asIs = (v: string) => v;
const lettersOnly = (v: string) => v.replace(/[^a-z]/g, "");

/** Digits with country code. A bare 10-digit number is taken as US. */
function normalizePhone(v: string): string {
  const digits = v.replace(/\D/g, "");
  if (digits.length === 10) return `1${digits}`;
  return digits.length >= 7 ? digits : "";
}

/** US zip: first five digits. Anything else: lower-case, no spaces. */
function normalizePostcode(v: string): string {
  const us = /^(\d{5})(-?\d{4})?$/.exec(v.replace(/\s/g, ""));
  return us ? us[1]! : v.replace(/\s/g, "");
}

/** Two-letter state code when that is what we were given. */
function normalizeState(v: string): string {
  return v.replace(/[^a-z]/g, "");
}

function normalizeCountry(v: string): string {
  const letters = lettersOnly(v);
  return letters.length === 2 ? letters : letters ? "" : "us";
}

function userData(person: MetaPerson = {}, context: MetaRequestContext = {}) {
  const data: Record<string, unknown> = {
    em: hashed(person.email, asIs),
    ph: hashed(person.phone, normalizePhone),
    fn: hashed(person.firstName, asIs),
    ln: hashed(person.lastName, asIs),
    ct: hashed(person.city, lettersOnly),
    st: hashed(person.state, normalizeState),
    zp: hashed(person.postcode, normalizePostcode),
    country: person.country !== undefined ? hashed(person.country || "us", normalizeCountry) : undefined,
    external_id: hashed(person.externalId, asIs),
    client_ip_address: context.ip,
    client_user_agent: context.userAgent,
    fbp: context.fbp,
    fbc: context.fbc,
  };
  for (const key of Object.keys(data)) {
    if (data[key] === undefined || data[key] === "") delete data[key];
  }
  return data;
}

/**
 * Send events to Meta. Never throws; returns whether Meta accepted them.
 * A no-op (false) when the Conversions API is not configured.
 */
export async function sendMetaEvents(events: MetaServerEvent[]): Promise<boolean> {
  if (!metaCapiConfigured() || events.length === 0) return false;

  const body: Record<string, unknown> = {
    data: events.map((event) => ({
      event_name: event.name,
      event_time: Math.floor((event.timeMs ?? Date.now()) / 1000),
      event_id: event.eventId,
      action_source: "website",
      ...(event.context?.sourceUrl ? { event_source_url: event.context.sourceUrl } : {}),
      user_data: userData(event.person, event.context),
      ...(event.customData ? { custom_data: event.customData } : {}),
    })),
  };
  const testCode = metaTestEventCode();
  if (testCode) body.test_event_code = testCode;

  const url = `https://graph.facebook.com/${metaGraphVersion()}/${metaPixelId()}/events`;
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        // The token goes in a header, never in the URL, so it cannot end up
        // in a request log.
        Authorization: `Bearer ${metaCapiAccessToken()}`,
      },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      const text = (await response.text()).slice(0, 500);
      console.error(
        `[meta] conversions api refused ${events.map((e) => e.name).join(", ")}: ${response.status} ${text}`
      );
      return false;
    }
    return true;
  } catch (error) {
    console.error(
      `[meta] conversions api unreachable for ${events.map((e) => e.name).join(", ")}`,
      error instanceof Error ? error.message : error
    );
    return false;
  }
}

/** The id both sides use for one order's Purchase event. */
export function purchaseEventId(orderNumber: string): string {
  return `purchase-${orderNumber}`;
}

function toMajor(minor: number, minorUnit: number): number {
  return Number((minor / 10 ** minorUnit).toFixed(minorUnit));
}

/**
 * Report a paid order as a Purchase. Call it once the order is marked paid;
 * a second call for the same order is harmless (same event id).
 */
export async function sendPurchaseEvent(
  order: OrderRecord,
  context: MetaRequestContext = {}
): Promise<boolean> {
  if (!metaCapiConfigured()) return false;

  const unit = order.currencyMinorUnit;
  const lines = order.items.filter((item) => item.sku);
  return sendMetaEvents([
    {
      name: "Purchase",
      eventId: purchaseEventId(order.orderNumber),
      timeMs: order.paidAt ?? Date.now(),
      customData: {
        currency: order.currency.toUpperCase(),
        value: toMajor(order.amountPaidMinor ?? order.totalMinor, unit),
        order_id: order.orderNumber,
        content_type: "product",
        content_ids: [...new Set(lines.map((item) => item.sku))],
        contents: lines.map((item) => ({
          id: item.sku,
          quantity: item.qty,
          item_price: toMajor(item.unitPriceMinor, unit),
        })),
        num_items: order.items.reduce((n, item) => n + item.qty, 0),
      },
      person: {
        email: order.buyer.email,
        phone: order.buyer.phone,
        firstName: order.buyer.firstName,
        lastName: order.buyer.lastName,
        city: order.buyer.city,
        state: order.buyer.state,
        postcode: order.buyer.postcode,
        country: order.buyer.country ?? "US",
        externalId: order.compliance?.customerId,
      },
      context,
    },
  ]);
}

/** Read what Meta needs from the request that caused an event. */
export function metaContextFromRequest(request: Request): MetaRequestContext {
  const header = (name: string) => request.headers.get(name)?.trim() || undefined;
  const cookie = (name: string): string | undefined => {
    const match = new RegExp(`(?:^|;\\s*)${name}=([^;]*)`).exec(request.headers.get("cookie") ?? "");
    if (!match) return undefined;
    const value = decodeURIComponent(match[1]!);
    // Meta's own cookie format: fb.<n>.<timestamp>.<id>
    return /^fb\.\d\.\d{6,}\.[\w.-]{1,300}$/.test(value) ? value : undefined;
  };
  const forwarded = header("x-forwarded-for")?.split(",")[0]?.trim() || header("x-real-ip");
  const referer = header("referer");
  return {
    ip: forwarded && /^[0-9a-fA-F.:]{3,45}$/.test(forwarded) ? forwarded : undefined,
    userAgent: header("user-agent")?.slice(0, 500),
    fbp: cookie("_fbp"),
    fbc: cookie("_fbc"),
    sourceUrl: referer && /^https?:\/\//.test(referer) ? referer.slice(0, 1000) : undefined,
  };
}

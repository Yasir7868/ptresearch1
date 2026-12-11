/**
 * lib/coupons/woo.ts — SERVER-ONLY. Turns a code the customer typed into a
 * `CouponRule` (lib/totals.ts), using the coupon as it is set up in
 * WooCommerce → Marketing → Coupons.
 *
 * Make a coupon in WP admin and it works here — no deploy. Honoured settings:
 *
 *   General      Discount type (percentage / fixed cart / fixed product),
 *                amount, allow free shipping, expiry date.
 *   Restrictions Minimum / maximum spend, individual use only, exclude sale
 *                items, products, exclude products, product categories,
 *                exclude categories, allowed emails (with * wildcards).
 *   Limits       Usage limit per coupon, limit usage to X items, usage limit
 *                per user.
 *
 * USAGE IS COUNTED IN TWO PLACES. Orders placed on this site live in its own
 * database, not in WooCommerce, so WooCommerce's usage counter does not see
 * them (and the REST API will not let us bump it). A limit is therefore
 * checked against WooCommerce's count PLUS this site's paid orders that used
 * the code.
 *
 * Only a published coupon is found: drafts, pending and trashed coupons read
 * as "does not exist", as they do in WooCommerce.
 *
 * The bulk-tier codes (content/bulk.ts) exist in WooCommerce to carry bulk
 * pricing; they are earned by quantity, never typed, so they read as unknown.
 */

import "server-only";
import { WooError, isWooConfigured, woo } from "@/lib/admin/woo/client";
import { toMinor } from "@/lib/admin/money";
import { db } from "@/lib/admin/db";
import { getCatalog } from "@/lib/woo/catalog";
import { bulkTiers } from "@/content/bulk";
import { cartPage } from "@/content/site-copy";
import {
  builtinCoupon,
  normalizeCouponCode,
  type CouponKind,
  type CouponRule,
} from "@/lib/totals";

/** The wc/v3 coupon fields read here (the API returns more). */
interface WooCoupon {
  id: number;
  code: string;
  status?: string;
  amount: string;
  discount_type: string;
  date_expires_gmt: string | null;
  usage_count: number | null;
  individual_use: boolean;
  product_ids: number[];
  excluded_product_ids: number[];
  usage_limit: number | null;
  usage_limit_per_user: number | null;
  limit_usage_to_x_items: number | null;
  free_shipping: boolean;
  product_categories: number[];
  excluded_product_categories: number[];
  exclude_sale_items: boolean;
  minimum_amount: string;
  maximum_amount: string;
  email_restrictions: string[];
  used_by: (string | number)[];
}

/** The account placing the order, when there is one. */
export interface CouponCustomer {
  id: string;
  email: string;
}

export type CouponLookup =
  | { ok: true; rule: CouponRule }
  /** `unavailable`: WooCommerce could not be asked — not the customer's fault. */
  | { ok: false; reason: string; unavailable?: boolean };

const KINDS: readonly CouponKind[] = ["percent", "fixed_cart", "fixed_product"];

/**
 * A short cache for lookups made while someone is typing codes in. Pricing an
 * order for payment always asks WooCommerce afresh (`fresh: true`).
 */
const CACHE_MS = 30_000;
const cache = new Map<string, { at: number; coupon: WooCoupon | null }>();

async function fetchWooCoupon(code: string, fresh: boolean): Promise<WooCoupon | null> {
  const key = code.toLowerCase();
  const hit = cache.get(key);
  if (!fresh && hit && Date.now() - hit.at < CACHE_MS) return hit.coupon;

  const list = await woo<WooCoupon[]>("/coupons", {
    query: { code: key, per_page: 1 },
    timeoutMs: 10_000,
  });
  const coupon =
    (Array.isArray(list) ? list : []).find(
      (c) =>
        normalizeCouponCode(String(c.code ?? "")) === normalizeCouponCode(code) &&
        (c.status === undefined || c.status === "publish")
    ) ?? null;

  if (cache.size > 500) cache.clear();
  cache.set(key, { at: Date.now(), coupon });
  return coupon;
}

/** WooCommerce's allowed-emails check: case-insensitive, `*` matches anything. */
function emailAllowed(email: string, patterns: string[]): boolean {
  const target = email.trim().toLowerCase();
  return patterns.some((raw) => {
    const pattern = raw.trim().toLowerCase();
    if (!pattern) return false;
    if (!pattern.includes("*")) return pattern === target;
    const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const body = pattern.split("*").map(escape).join(".*");
    return new RegExp(`^${body}$`).test(target);
  });
}

/** Paid orders on this site that used `code` — in total, and by this account. */
function localUses(code: string, customerId: string | null): { total: number; mine: number } {
  const rows = db()
    .prepare(
      `SELECT coupons, customer_id FROM orders
        WHERE payment_status = 'paid' AND bulk_tier IS NULL
          AND coupons IS NOT NULL AND UPPER(coupons) LIKE ?`
    )
    .all(`%${code.toUpperCase()}%`) as { coupons: string; customer_id: string | null }[];
  let total = 0;
  let mine = 0;
  for (const row of rows) {
    if (!String(row.coupons).toUpperCase().split(",").includes(code.toUpperCase())) continue;
    total += 1;
    if (customerId && row.customer_id === customerId) mine += 1;
  }
  return { total, mine };
}

/**
 * Which catalog lines the coupon discounts, by WooCommerce's rules: inside
 * the product or category list when either is set (either one is enough),
 * and never an excluded product, excluded category or — when "Exclude sale
 * items" is ticked — a discounted size. null when it has no restrictions.
 */
async function eligibleLineIds(coupon: WooCoupon): Promise<number[] | null> {
  const include = coupon.product_ids ?? [];
  const exclude = coupon.excluded_product_ids ?? [];
  const includeCats = coupon.product_categories ?? [];
  const excludeCats = coupon.excluded_product_categories ?? [];
  if (
    !include.length &&
    !exclude.length &&
    !includeCats.length &&
    !excludeCats.length &&
    !coupon.exclude_sale_items
  ) {
    return null;
  }

  const ids: number[] = [];
  for (const product of await getCatalog()) {
    const cats = product.wooCategoryIds ?? [];
    const valid = (lineIds: number[], onSale: boolean): boolean => {
      let ok = !include.length && !includeCats.length;
      if (include.length && lineIds.some((id) => include.includes(id))) ok = true;
      if (includeCats.length && cats.some((c) => includeCats.includes(c))) ok = true;
      if (lineIds.some((id) => exclude.includes(id))) ok = false;
      if (cats.some((c) => excludeCats.includes(c))) ok = false;
      if (coupon.exclude_sale_items && onSale) ok = false;
      return ok;
    };

    if (product.kind === "variable") {
      for (const v of product.variations ?? []) {
        if (valid([v.variationId, product.productId], v.priceMinor < v.regularPriceMinor)) {
          ids.push(v.variationId);
        }
      }
    } else if (valid([product.productId], product.onSale)) {
      ids.push(product.productId);
    }
  }
  return ids;
}

function positiveOrNull(n: number | null | undefined): number | null {
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Look a code up and check everything that does not depend on the cart.
 *
 * `customer` is the signed-in account, if any. Without one, allowed-emails
 * and per-user limits are left for checkout, where an account is required
 * and they are checked again.
 */
export async function lookupCoupon(
  rawCode: string,
  options: { customer?: CouponCustomer | null; fresh?: boolean } = {}
): Promise<CouponLookup> {
  const code = normalizeCouponCode(rawCode);
  const copy = cartPage.couponErrors;
  const notFound: CouponLookup = { ok: false, reason: cartPage.couponNotFound(code) };

  if (!code || code.length > 40) return notFound;
  if (bulkTiers.some((t) => t.code.toUpperCase() === code)) return notFound;

  let coupon: WooCoupon | null = null;
  if (isWooConfigured()) {
    try {
      coupon = await fetchWooCoupon(code, options.fresh ?? false);
    } catch (error) {
      if (!(error instanceof WooError && error.kind === "not_found")) {
        console.error(`[coupons] could not look up ${code} in WooCommerce`, error);
        return { ok: false, reason: copy.unavailable, unavailable: true };
      }
    }
  }

  if (!coupon) {
    const builtin = builtinCoupon(code);
    return builtin ? { ok: true, rule: builtin } : notFound;
  }

  const kind = KINDS.find((k) => k === coupon.discount_type);
  if (!kind) {
    // A type added by a plugin (e.g. a "buy X get Y" extension) — this site
    // cannot price it, so it is refused rather than guessed at.
    console.warn(`[coupons] ${code} has unsupported discount type "${coupon.discount_type}"`);
    return notFound;
  }

  if (coupon.date_expires_gmt) {
    const gmt = coupon.date_expires_gmt;
    const expires = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(gmt) ? gmt : `${gmt}Z`);
    if (Number.isFinite(expires) && Date.now() >= expires) {
      return { ok: false, reason: copy.expired(code) };
    }
  }

  const customer = options.customer ?? null;
  const usageLimit = positiveOrNull(coupon.usage_limit);
  const perUserLimit = positiveOrNull(coupon.usage_limit_per_user);
  if (usageLimit !== null || perUserLimit !== null) {
    const local = localUses(code, customer?.id ?? null);
    if (usageLimit !== null && (coupon.usage_count ?? 0) + local.total >= usageLimit) {
      return { ok: false, reason: copy.usageLimit(code) };
    }
    if (perUserLimit !== null && customer) {
      const email = customer.email.trim().toLowerCase();
      const wooUses = (coupon.used_by ?? []).filter(
        (u) => String(u).trim().toLowerCase() === email
      ).length;
      if (wooUses + local.mine >= perUserLimit) {
        return { ok: false, reason: copy.usageLimit(code) };
      }
    }
  }

  const allowed = (coupon.email_restrictions ?? []).filter((e) => e.trim());
  if (allowed.length > 0 && customer && !emailAllowed(customer.email, allowed)) {
    return { ok: false, reason: copy.notYours(code) };
  }

  let eligibleIds: number[] | null;
  try {
    eligibleIds = await eligibleLineIds(coupon);
  } catch (error) {
    console.error(`[coupons] could not resolve products for ${code}`, error);
    return { ok: false, reason: copy.unavailable, unavailable: true };
  }

  const amount =
    kind === "percent"
      ? Math.min(Math.max(Number.parseFloat(coupon.amount) || 0, 0), 100)
      : Math.max(toMinor(coupon.amount), 0);

  return {
    ok: true,
    rule: {
      code,
      kind,
      amount,
      eligibleIds,
      freeShipping: Boolean(coupon.free_shipping),
      minimumSpendMinor: positiveOrNull(toMinor(coupon.minimum_amount)),
      maximumSpendMinor: positiveOrNull(toMinor(coupon.maximum_amount)),
      individualUse: Boolean(coupon.individual_use),
      limitItems: positiveOrNull(coupon.limit_usage_to_x_items),
    },
  };
}

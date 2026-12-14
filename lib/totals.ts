/**
 * lib/totals.ts — cart pricing. ISOMORPHIC and side-effect free.
 *
 * Extracted from lib/cart.tsx so the server can price an order with exactly
 * the arithmetic the browser showed. Two implementations of money rules is one
 * too many: the checkout quotes a number, the server charges a number, and
 * they have to be the same number or customers get charged something they
 * never agreed to.
 *
 * Do not import React here, and do not add a "use client" directive — a server
 * route imports this module.
 *
 * The rules, in order:
 *   1. Coupons — WooCommerce coupons created in WP admin, resolved into a
 *      `CouponRule` by the server (lib/coupons/woo.ts), plus the standing PT25
 *      code as a fallback when WooCommerce has no coupon by that name. Percent,
 *      fixed-cart and fixed-product discounts follow WooCommerce's own maths:
 *      each coupon is worked out on the line's price and no line is ever taken
 *      below zero. Lines flagged `excludedFromCoupons` are never discounted
 *      (no product sold today sets the flag).
 *   2. Bulk tiers — an automatic percentage earned by the discountable unit
 *      count (content/bulk.ts), on the same base.
 *   3. PROMO CODES DO NOT APPLY TO BULK ORDERS (owner rule, 2026-09-22). Once
 *      a tier is earned, bulk pricing is the pricing; a code already in the
 *      cart goes dormant and is reported on `blockedCoupons`.
 *   4. Free shipping over $200 post-discount on the full merchandise total,
 *      OR from the bulk ladder's free-shipping rung regardless of total, OR
 *      from a coupon with "Allow free shipping" ticked. Below all of those,
 *      shipping is the flat rate (brandConfig.promos.flatShipping) and is part
 *      of the total. An empty cart has no shipping (null).
 *
 * What only the server can know — expiry, usage limits, email restrictions —
 * is checked when a code is looked up (lib/coupons/woo.ts), not here. What
 * depends on the cart — minimum/maximum spend, whether any line is eligible —
 * is checked here, so the cart reacts as items change.
 */

import { brandConfig } from "@/content/brand-config";
import { cartPage } from "@/content/site-copy";
import { formatMinor } from "@/lib/format";
import {
  bestTier,
  bulkDiscountMinor,
  earnsFreeShipping,
  qualifyingUnits,
} from "@/lib/bulk";

/**
 * The subset of a cart line that pricing depends on. `productId` matters:
 * bulk tiers are earned PER PRODUCT across its strengths, so lines that share
 * one are counted together (lib/bulk.ts). `variationId` matters to coupons
 * restricted to particular products or sizes.
 */
export interface PricedLine {
  productId?: number | undefined;
  variationId?: number | undefined;
  price: number;
  qty: number;
  excludedFromCoupons?: boolean | undefined;
}

// ---------------------------------------------------------------------------
// Coupons
// ---------------------------------------------------------------------------

export type CouponKind = "percent" | "fixed_cart" | "fixed_product";

/**
 * One coupon, reduced to what the cart maths needs. Built by the server from
 * the WooCommerce coupon (lib/coupons/woo.ts) and carried by the browser cart,
 * so both sides price it identically.
 */
export interface CouponRule {
  /** Upper-case code, as shown to the customer. */
  code: string;
  kind: CouponKind;
  /** percent: the percentage (12.5 = 12.5%). fixed_*: minor units. */
  amount: number;
  /**
   * Line ids — the variation id for a sized product, else the product id —
   * this coupon discounts. null = every line. The server resolves WooCommerce's
   * product / category / sale-item restrictions into this list.
   */
  eligibleIds: number[] | null;
  /** WooCommerce "Allow free shipping". */
  freeShipping: boolean;
  /** Minimum / maximum cart subtotal, minor units. */
  minimumSpendMinor: number | null;
  maximumSpendMinor: number | null;
  /** WooCommerce "Individual use only": not combinable with other coupons. */
  individualUse: boolean;
  /** WooCommerce "Limit usage to X items" (percent / fixed-product only). */
  limitItems: number | null;
}

/** How a code is compared everywhere: trimmed, upper case. */
export function normalizeCouponCode(code: string): string {
  return code.trim().toUpperCase();
}

/**
 * The standing promo code (content/brand-config.ts) as a rule. Used only when
 * WooCommerce has no coupon by that name, so a PT25 created in WP admin takes
 * over with whatever settings it has there.
 */
export function builtinCoupon(code: string): CouponRule | null {
  const promo = brandConfig.promos.coupon;
  if (normalizeCouponCode(code) !== promo.code) return null;
  return {
    code: promo.code,
    kind: "percent",
    amount: promo.percentOff,
    eligibleIds: null,
    freeShipping: false,
    minimumSpendMinor: null,
    maximumSpendMinor: null,
    individualUse: false,
    limitItems: null,
  };
}

/**
 * Shape-check a rule read from storage or the network. Returns null for
 * anything that is not a well-formed rule, so a stale or tampered value can
 * never price a cart (the server re-prices regardless).
 */
export function parseCouponRule(value: unknown): CouponRule | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
  const numOrNull = (x: unknown) => x === null || (num(x) && x >= 0);
  if (
    typeof v.code !== "string" ||
    !v.code ||
    !(v.kind === "percent" || v.kind === "fixed_cart" || v.kind === "fixed_product") ||
    !num(v.amount) ||
    v.amount < 0 ||
    !(v.eligibleIds === null || (Array.isArray(v.eligibleIds) && v.eligibleIds.every(num))) ||
    typeof v.freeShipping !== "boolean" ||
    !numOrNull(v.minimumSpendMinor) ||
    !numOrNull(v.maximumSpendMinor) ||
    typeof v.individualUse !== "boolean" ||
    !numOrNull(v.limitItems)
  ) {
    return null;
  }
  return {
    code: normalizeCouponCode(v.code),
    kind: v.kind,
    amount: v.kind === "percent" ? Math.min(v.amount, 100) : Math.trunc(v.amount),
    eligibleIds: v.eligibleIds as number[] | null,
    freeShipping: v.freeShipping,
    minimumSpendMinor: v.minimumSpendMinor as number | null,
    maximumSpendMinor: v.maximumSpendMinor as number | null,
    individualUse: v.individualUse,
    limitItems: v.limitItems as number | null,
  };
}

/** The id a coupon restriction is matched against for this line. */
function lineCouponId(line: PricedLine): number | undefined {
  return line.variationId ?? line.productId;
}

function isEligible(rule: CouponRule, line: PricedLine): boolean {
  if (line.excludedFromCoupons) return false;
  if (rule.eligibleIds === null) return true;
  const id = lineCouponId(line);
  return id !== undefined && rule.eligibleIds.includes(id);
}

/**
 * Why this cart does not qualify for the coupon, in WooCommerce's words, or
 * null when it does. Only the cart-dependent conditions — the rest were
 * checked when the code was looked up.
 */
export function couponCartProblem(
  rule: CouponRule,
  items: PricedLine[],
  currencyMinorUnit = 2
): string | null {
  const copy = cartPage.couponErrors;
  const subtotal = items.reduce((sum, i) => sum + i.price * i.qty, 0);
  if (rule.minimumSpendMinor !== null && rule.minimumSpendMinor > 0 && subtotal < rule.minimumSpendMinor) {
    return copy.minSpend(formatMinor(rule.minimumSpendMinor, currencyMinorUnit));
  }
  if (rule.maximumSpendMinor !== null && rule.maximumSpendMinor > 0 && subtotal > rule.maximumSpendMinor) {
    return copy.maxSpend(formatMinor(rule.maximumSpendMinor, currencyMinorUnit));
  }
  if (!items.some((i) => isEligible(rule, i))) return copy.notApplicable;
  return null;
}

/**
 * The discount one coupon gives, taken out of `remaining` (each line's
 * not-yet-discounted amount) so stacked coupons can never push a line below
 * zero. Lines are worked most expensive first, as WooCommerce does, which is
 * what decides where "Limit usage to X items" lands.
 */
function applyCoupon(rule: CouponRule, items: PricedLine[], remaining: number[]): number {
  const order = items
    .map((line, idx) => ({ line, idx }))
    .filter(({ line }) => isEligible(rule, line))
    .sort((a, b) => b.line.price - a.line.price);

  let total = 0;

  if (rule.kind === "fixed_cart") {
    const base = order.reduce((sum, { idx }) => sum + remaining[idx]!, 0);
    const amount = Math.min(rule.amount, base);
    if (amount <= 0) return 0;
    // Spread in proportion to each line's remaining amount, then hand out the
    // cents lost to rounding one at a time.
    let given = 0;
    for (const { idx } of order) {
      const share = Math.floor((amount * remaining[idx]!) / base);
      remaining[idx]! -= share;
      given += share;
    }
    for (const { idx } of order) {
      if (given >= amount) break;
      if (remaining[idx]! > 0) {
        remaining[idx]! -= 1;
        given += 1;
      }
    }
    return given;
  }

  let unitsLeft = rule.limitItems && rule.limitItems > 0 ? rule.limitItems : Infinity;
  for (const { line, idx } of order) {
    if (unitsLeft <= 0) break;
    const units = Math.min(line.qty, unitsLeft);
    unitsLeft -= units;
    const wanted =
      rule.kind === "percent"
        ? // The epsilon keeps 19.99 × 3 × 15% from flooring a cent low on float noise.
          Math.floor((line.price * units * rule.amount) / 100 + 1e-9)
        : Math.min(rule.amount, line.price) * units;
    const d = Math.max(0, Math.min(wanted, remaining[idx]!));
    remaining[idx]! -= d;
    total += d;
  }
  return total;
}

// ---------------------------------------------------------------------------
// Totals
// ---------------------------------------------------------------------------

/** Adapter-canonical cart totals, in minor units. */
export interface Totals {
  itemsSubtotal: number;
  discount: number;
  /** null = empty cart; 0 = free; otherwise the flat rate, included in `total`. */
  shipping: number | null;
  total: number;
  currencyMinorUnit: number;
  /**
   * Codes in force. While bulk pricing is in force this still lists the codes
   * the buyer entered (they count again if the cart drops below bulk), and
   * `blockedCoupons` repeats them.
   */
  appliedCoupons: string[];
  blockedCoupons: string[];
  /** Codes in the cart this cart does not qualify for, and why. */
  unmetCoupons: { code: string; reason: string }[];
  bulkUnits: number;
  bulkTier: { code: string; percentOff: number } | null;
}

export const EMPTY_TOTALS: Totals = {
  itemsSubtotal: 0,
  discount: 0,
  shipping: null,
  total: 0,
  currencyMinorUnit: 2,
  appliedCoupons: [],
  blockedCoupons: [],
  unmetCoupons: [],
  bulkUnits: 0,
  bulkTier: null,
};

export function computeTotals(items: PricedLine[], coupons: CouponRule[]): Totals {
  const currencyMinorUnit = 2;
  const itemsSubtotal = items.reduce((sum, i) => sum + i.price * i.qty, 0);
  // Bulk tiers are earned per product across its strengths, so the ladder is
  // applied to grouped lines rather than to the order as a whole.
  const bulkDiscount = bulkDiscountMinor(items);
  const earnedTier = bestTier(items);
  // Units that actually earned a tier — not every unit in the cart.
  const bulkUnits = qualifyingUnits(items);

  const codes = coupons.map((c) => c.code);
  let appliedCoupons: string[] = [];
  const unmetCoupons: { code: string; reason: string }[] = [];
  let couponDiscount = 0;
  let couponFreeShipping = false;

  if (earnedTier) {
    // Bulk pricing, once earned, replaces promo codes outright.
    appliedCoupons = codes;
  } else {
    const remaining = items.map((i) => i.price * i.qty);
    for (const rule of coupons) {
      const problem = couponCartProblem(rule, items, currencyMinorUnit);
      if (problem) {
        unmetCoupons.push({ code: rule.code, reason: problem });
        continue;
      }
      appliedCoupons.push(rule.code);
      couponDiscount += applyCoupon(rule, items, remaining);
      if (rule.freeShipping) couponFreeShipping = true;
    }
  }

  const discount = earnedTier ? bulkDiscount : couponDiscount;

  // Codes that are in the cart but earning nothing because bulk is in force.
  const blockedCoupons = earnedTier ? codes : [];

  const merchandise = itemsSubtotal - discount;

  const freeShipping =
    merchandise >= brandConfig.promos.freeShipping.thresholdMinor ||
    earnsFreeShipping(items) ||
    couponFreeShipping;
  const shipping: number | null =
    items.length === 0
      ? null
      : freeShipping
        ? 0
        : brandConfig.promos.flatShipping.rateMinor;

  return {
    itemsSubtotal,
    discount,
    shipping,
    total: merchandise + (shipping ?? 0),
    currencyMinorUnit,
    appliedCoupons,
    blockedCoupons,
    unmetCoupons,
    bulkUnits,
    bulkTier: earnedTier
      ? { code: earnedTier.code, percentOff: earnedTier.percentOff }
      : null,
  };
}

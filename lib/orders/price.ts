/**
 * lib/orders/price.ts — SERVER-ONLY. Re-prices a submitted cart from source.
 *
 * THE POINT OF THIS MODULE. The browser tells us what it wants to buy; it does
 * not get to tell us what that costs. Every line is re-looked-up in the live
 * catalog and re-priced here, and the totals are recomputed with the shared
 * arithmetic (lib/totals.ts) rather than trusted from the request. A customer
 * editing the JSON on its way out changes what they receive, never what they
 * pay.
 *
 * The client sends only references: product id, variation id, quantity.
 *
 * WHAT IS ADDED TO AN ORDER. The priced lines are the lines the customer
 * submitted, plus the included bottles marked `orderLine` in the sale offer
 * when the order qualifies (owner request 2026-12-31: the Klow Blend on
 * orders of $150+). Those are no-charge lines, flagged `gift`, added after
 * the totals are computed so they never change what is charged. They are
 * never cart lines (processor review 2026-12). Gift cards are not sold.
 *
 * Anything that cannot be priced is rejected, not silently dropped: an order
 * missing a line the customer expected is its own kind of wrong.
 */

import "server-only";
import { getCatalog } from "@/lib/woo/catalog";
import type { Product } from "@/lib/woo/types";
import {
  computeTotals,
  normalizeCouponCode,
  type CouponRule,
  type Totals,
} from "@/lib/totals";
import { lookupCoupon, type CouponCustomer } from "@/lib/coupons/woo";
import { cartPage } from "@/content/site-copy";
import { includedOrderLines } from "./included";

/** One line as the browser submits it — references and quantity only. */
export interface SubmittedLine {
  productId: number;
  variationId?: number | undefined;
  qty: number;
  /** Per-line data, when a product carries any. */
  meta?: { label: string; value: string }[] | undefined;
}

/** A line after the server has priced it. Authoritative. */
export interface PricedOrderLine {
  lineKey: string;
  sku: string;
  name: string;
  dose: string;
  productId: number;
  variationId?: number | undefined;
  unitPriceMinor: number;
  qty: number;
  lineTotalMinor: number;
  meta?: { label: string; value: string }[] | undefined;
  excludedFromCoupons: boolean;
  /** A no-charge included line the site added at checkout (see above). */
  gift?: true | undefined;
}

export interface PricedCart {
  lines: PricedOrderLine[];
  totals: Totals;
}

export class PricingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PricingError";
  }
}

/** Hard cap per line — a guard against a runaway or hostile quantity. */
const MAX_LINE_QTY = 999;

/** Price one catalog line from the live catalog record. */
function priceCatalogLine(line: SubmittedLine, product: Product): PricedOrderLine {
  if (!product.isInStock || !product.isPurchasable) {
    throw new PricingError(`${product.displayName} is no longer available.`);
  }

  let unitPriceMinor = product.priceMinor;
  let dose = product.size ?? "";
  let variationId: number | undefined;

  if (product.kind === "variable") {
    const variations = product.variations ?? [];
    const variation = variations.find((v) => v.variationId === line.variationId);
    if (!variation) {
      throw new PricingError(`Select a size for ${product.displayName}.`);
    }
    unitPriceMinor = variation.priceMinor;
    dose = variation.size;
    variationId = variation.variationId;
  }

  // A line with no price is a product that is not finished being set up in
  // the store, not a free one. Refuse it rather than charge nothing for it.
  if (!Number.isFinite(unitPriceMinor) || unitPriceMinor <= 0) {
    throw new PricingError(`${product.displayName} is not available in that size.`);
  }

  const qty = Math.trunc(line.qty);
  if (!Number.isFinite(qty) || qty < 1 || qty > MAX_LINE_QTY) {
    throw new PricingError(`Invalid quantity for ${product.displayName}.`);
  }

  return {
    lineKey: `${product.sku}__${dose}`,
    sku: product.sku,
    // GLP rule (PRODUCT.md #1): the mapper's coded display name, never raw.
    name: product.displayName,
    dose,
    productId: product.productId,
    ...(variationId !== undefined ? { variationId } : {}),
    unitPriceMinor,
    qty,
    lineTotalMinor: unitPriceMinor * qty,
    excludedFromCoupons: false,
  };
}

/**
 * Re-price a submitted cart against the live catalog and recompute totals.
 *
 * @throws PricingError with a message safe to show the customer.
 */
export async function priceSubmittedCart(
  lines: SubmittedLine[],
  submittedCoupons: string[] = [],
  customer: CouponCustomer | null = null
): Promise<PricedCart> {
  if (!Array.isArray(lines) || lines.length === 0) {
    throw new PricingError("Your cart is empty.");
  }

  const catalog = await getCatalog();
  const byId = new Map(catalog.map((p) => [p.productId, p]));

  const priced: PricedOrderLine[] = [];
  for (const line of lines) {
    const product = byId.get(line.productId);
    if (!product) {
      throw new PricingError("An item in your cart is no longer available.");
    }
    priced.push(priceCatalogLine(line, product));
  }

  // Every code is looked up in WooCommerce again, fresh, against this
  // account — the rule the browser priced with is not trusted. A code that no
  // longer holds (expired, used up, not this customer's) stops the order with
  // WooCommerce's reason, rather than quietly charging a different total.
  // The totals module then decides whether each applies to this cart at all
  // (minimum spend, eligible products; bulk orders refuse promo codes).
  const codes = submittedCoupons
    .map(normalizeCouponCode)
    .filter((c, i, all) => c.length > 0 && all.indexOf(c) === i);
  const coupons: CouponRule[] = [];
  for (const code of codes) {
    const found = await lookupCoupon(code, { customer, fresh: true });
    if (!found.ok) throw new PricingError(found.reason);
    coupons.push(found.rule);
  }
  const solo = coupons.find((c) => c.individualUse);
  if (solo && coupons.length > 1) {
    throw new PricingError(cartPage.couponErrors.individualUse(solo.code));
  }

  const totals = computeTotals(
    priced.map((l) => ({
      // productId is load-bearing: bulk tiers are earned per product across
      // its strengths (lib/bulk.ts). Dropping it here would silently price
      // every order at full price no matter how many units were bought.
      productId: l.productId,
      // Coupons restricted to particular sizes match on the variation id.
      variationId: l.variationId,
      price: l.unitPriceMinor,
      qty: l.qty,
      excludedFromCoupons: l.excludedFromCoupons,
    })),
    coupons
  );

  // The included bottles this order qualifies for, as no-charge lines. One
  // that is out of stock or missing from the catalog is left off rather than
  // stopping a paid order.
  for (const gift of includedOrderLines(totals.itemsSubtotal - totals.discount)) {
    const product = byId.get(gift.productId);
    if (!product || !product.isInStock) continue;
    const variation =
      product.kind === "variable"
        ? (product.variations ?? []).find((v) => v.variationId === gift.variationId)
        : undefined;
    if (product.kind === "variable" && !variation) continue;
    const dose = variation?.size ?? product.size ?? "";
    priced.push({
      lineKey: `${product.sku}__${dose}__included`,
      sku: product.sku,
      name: product.displayName,
      dose,
      productId: product.productId,
      ...(variation ? { variationId: variation.variationId } : {}),
      unitPriceMinor: 0,
      qty: 1,
      lineTotalMinor: 0,
      excludedFromCoupons: true,
      gift: true,
    });
  }

  return { lines: priced, totals };
}

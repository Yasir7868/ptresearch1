/**
 * lib/gifts.ts — free gifts earned by an order. ISOMORPHIC, side-effect free.
 *
 * One implementation for both sides, like lib/totals.ts: the browser cart
 * shows the gifts (lib/cart.tsx) and the server adds them to the order it
 * stores (lib/orders/price.ts). The rules are brandConfig.promos.freeGifts.
 *
 * A gift is never a cart line the customer owns: it is DERIVED from the paid
 * lines every time, so it appears when earned, disappears when the order
 * drops back under its threshold, and cannot be bought, multiplied or kept
 * by editing storage. It costs nothing and stays out of pricing entirely —
 * it must not reach computeTotals, where a free unit would count toward that
 * product's bulk tier.
 *
 * The threshold is measured on the merchandise subtotal before discounts,
 * gift cards excluded (store credit is not merchandise, and a gift-card-only
 * order ships nothing to put a vial in).
 */

import { brandConfig } from "@/content/brand-config";
import type { Product } from "@/lib/woo/types";

interface GiftRule {
  productId: number;
  variationId?: number;
  minSubtotalMinor: number;
}

const RULES: readonly GiftRule[] = brandConfig.promos.freeGifts;

/** A gift rule joined to its catalog record — everything a line needs. */
export interface ResolvedGift {
  productId: number;
  variationId?: number | undefined;
  sku: string;
  name: string;
  dose: string;
  image?: string | undefined;
  /** What this size sells for — the saving a free one represents. */
  listPriceMinor: number;
  minSubtotalMinor: number;
}

/** The subset of a line the gift threshold depends on. */
interface GiftBaseLine {
  price: number;
  qty: number;
  excludedFromCoupons?: boolean | undefined;
}

/**
 * Join the rules to the catalog. A gift that is missing, out of stock or
 * whose size no longer exists is left out — an order is never blocked, and
 * never promised a vial the store cannot ship.
 */
export function resolveGifts(catalog: Product[]): ResolvedGift[] {
  const gifts: ResolvedGift[] = [];
  for (const rule of RULES) {
    const product = catalog.find((p) => p.productId === rule.productId);
    if (!product || !product.isInStock) continue;

    let dose = product.size ?? "";
    let listPriceMinor = product.regularPriceMinor;
    if (rule.variationId !== undefined) {
      const variation = product.variations?.find(
        (v) => v.variationId === rule.variationId
      );
      if (!variation) continue;
      dose = variation.size;
      listPriceMinor = variation.regularPriceMinor;
    }

    gifts.push({
      productId: product.productId,
      variationId: rule.variationId,
      sku: product.sku,
      // GLP rule (PRODUCT.md #1): the mapper's display name, never raw.
      name: product.displayName,
      dose,
      image: product.images[0]?.src,
      listPriceMinor,
      minSubtotalMinor: rule.minSubtotalMinor,
    });
  }
  return gifts;
}

/** Merchandise subtotal the thresholds are measured against. */
export function giftBaseMinor(lines: GiftBaseLine[]): number {
  return lines.reduce(
    (sum, l) => (l.excludedFromCoupons ? sum : sum + l.price * l.qty),
    0
  );
}

/** The gifts this order has earned. None without merchandise in it. */
export function earnedGifts(
  gifts: ResolvedGift[],
  lines: GiftBaseLine[]
): ResolvedGift[] {
  const base = giftBaseMinor(lines);
  if (base <= 0) return [];
  return gifts.filter((g) => base >= g.minSubtotalMinor);
}

/** The nearest gift not yet earned, and how far the order is from it. */
export function nextGift(
  gifts: ResolvedGift[],
  lines: GiftBaseLine[]
): { gift: ResolvedGift; remainingMinor: number } | null {
  const base = giftBaseMinor(lines);
  if (base <= 0) return null;
  const pending = gifts
    .filter((g) => base < g.minSubtotalMinor)
    .sort((a, b) => a.minSubtotalMinor - b.minSubtotalMinor)[0];
  return pending
    ? { gift: pending, remainingMinor: pending.minSubtotalMinor - base }
    : null;
}

/** Stable identity of a gift line — never collides with a bought line. */
export function giftLineKey(gift: ResolvedGift): string {
  return `gift__${gift.productId}__${gift.variationId ?? ""}`;
}

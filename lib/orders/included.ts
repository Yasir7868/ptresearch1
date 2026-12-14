/**
 * lib/orders/included.ts — which advertised "included" bottles fulfilment
 * packs with an order. Isomorphic, no secrets.
 *
 * The site advertises the offer (redesignHome.heroPromo) and fulfilment packs
 * the bottles. NOTHING HERE ADDS A LINE TO A CART OR AN ORDER (PRODUCT.md,
 * processor review 2026-12): this only answers "which bottles go in this
 * box", so staff do not have to work out the $150 rule by hand.
 *
 * An offer with `minimumMinor` applies when the order's merchandise — items
 * after discounts, before shipping — reaches it.
 */

import { redesignHome } from "@/content/site-copy";

/** Names of the included bottles for an order of this merchandise value. */
export function includedWithOrder(merchandiseMinor: number): string[] {
  const promo = redesignHome.heroPromo;
  if (!promo.enabled) return [];
  return promo.gifts
    .filter((g) => merchandiseMinor >= (g.minimumMinor ?? 0))
    .map((g) => g.name);
}

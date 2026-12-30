/**
 * lib/orders/included.ts — which advertised "included" bottles fulfilment
 * packs with an order. Isomorphic, no secrets.
 *
 * The site advertises the offer (redesignHome.heroPromo) and fulfilment packs
 * the bottles. NOTHING HERE TOUCHES THE CART (PRODUCT.md, processor review
 * 2026-12). A gift marked `orderLine` (the Klow Blend, owner request
 * 2026-12-31) is listed at checkout and written onto the order as a no-charge
 * line by lib/orders/price.ts; the rest are a packing note only.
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

/** The included bottles that go on the order as a no-charge line. */
export function includedOrderLines(
  merchandiseMinor: number
): { productId: number; variationId?: number; name: string }[] {
  const promo = redesignHome.heroPromo;
  if (!promo.enabled) return [];
  return promo.gifts
    .filter((g) => g.orderLine && merchandiseMinor >= (g.minimumMinor ?? 0))
    .map((g) => ({
      productId: g.productId,
      ...(g.variationId !== undefined ? { variationId: g.variationId } : {}),
      name: g.name,
    }));
}

/**
 * Included bottles the order does NOT already list as a line: what the packer
 * still has to be told about in a note.
 */
export function packWithNote(
  merchandiseMinor: number,
  items: { productId?: number | undefined; unitPriceMinor: number }[]
): string[] {
  const promo = redesignHome.heroPromo;
  if (!promo.enabled) return [];
  const onOrder = new Set(
    items.filter((i) => i.unitPriceMinor === 0 && i.productId).map((i) => i.productId)
  );
  return promo.gifts
    .filter((g) => merchandiseMinor >= (g.minimumMinor ?? 0) && !onOrder.has(g.productId))
    .map((g) => g.name);
}

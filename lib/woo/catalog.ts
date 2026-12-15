/**
 * lib/woo/catalog.ts — SERVER-ONLY. The one place the site asks for products.
 *
 * getCatalog()        -> every product, mapped, categorized, variation-priced,
 *                        sorted (category order, then name).
 * getProductBySlug()  -> a single product via the same mapping path.
 *
 * Both are wrapped in React `cache()` so repeated calls within one request/
 * render dedupe to a single upstream fetch batch.
 *
 * Variable products (the 3 GLP compounds) carry only variation ids + size
 * attributes on the parent; per-size prices come from one getVariations() list call
 * calls, keyed back onto each variation here.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cache } from "react";
import type { CoaMap, Product, StoreApiProduct, VariationPrice } from "./types";
import { getProduct, getProducts, getVariations, StoreApiError } from "./store-api";
import { mapProduct } from "./mapper";
import { applyLocalContent } from "./local-content";
import { CATEGORIES, categoryForSlug } from "@/content/taxonomy";

// ---------------------------------------------------------------------------
// COA / purity enrichment (optional; written by another agent)
// ---------------------------------------------------------------------------

let coaCache: CoaMap | null = null;

/**
 * Load content/coa-map.json if it exists. Graceful: a missing or malformed
 * file yields an empty map (no purity/COA enrichment) rather than an error.
 */
function loadCoaMap(): CoaMap {
  if (coaCache) return coaCache;
  try {
    const path = join(process.cwd(), "content", "coa-map.json");
    coaCache = JSON.parse(readFileSync(path, "utf8")) as CoaMap;
  } catch {
    coaCache = {};
  }
  return coaCache;
}

// ---------------------------------------------------------------------------
// Variation pricing
// ---------------------------------------------------------------------------

/**
 * Products the storefront lists. The live store carries entries that are not
 * research compounds or are not finished being set up (an unpriced SKU): anything not purchasable with no price is left out rather than shown
 * at $0.00. Direct /product/<slug> access still resolves them.
 *
 * A VARIABLE product is judged by its sizes, not by the parent record. When
 * one size has no price, WooCommerce can report the whole parent as
 * "not purchasable, price 0" even though the other sizes are priced and on
 * sale (seen 2026-12-15: GLP2-TZ and GLP3-RT vanished from the catalog because
 * their 10mg size was unpriced). If any size can be sold, the product lists.
 */
function isListable(
  p: StoreApiProduct,
  variationPrices: Record<number, VariationPrice>
): boolean {
  if (p.type === "variable" && Array.isArray(p.variations)) {
    if (p.variations.some((v) => variationPrices[v.id]?.available)) return true;
  }
  const minor = parseInt(p.prices?.price ?? "", 10);
  return Boolean(p.is_purchasable) || (Number.isFinite(minor) && minor > 0);
}

/**
 * Sizes that exist in WooCommerce but are not carried (owner request
 * 2026-12-15): GLP2-TZ is sold in 10mg and 30mg only, GLP1-SM in 10mg only.
 * Keyed by variation id. A size listed here is hidden from the catalog and
 * refused at checkout, exactly like an unpriced one.
 */
const NOT_CARRIED = new Set<number>([
  8085, // GLP2-TZ 20mg
  8087, // GLP2-TZ 60mg
  8080, // GLP1-SM 15mg
  8081, // GLP1-SM 20mg
  8082, // GLP1-SM 30mg
  8083, // GLP1-SM 50mg
]);

/** Collect every variation id referenced by the given products. */
function variationIdsOf(products: StoreApiProduct[]): number[] {
  const ids: number[] = [];
  for (const p of products) {
    if (p.type === "variable" && Array.isArray(p.variations)) {
      for (const v of p.variations) ids.push(v.id);
    }
  }
  return ids;
}

/**
 * Fetch all given variations in one list request and build a
 * variationId -> { priceMinor, regularPriceMinor } map. The regular price is
 * what makes a per-size discount visible on the card and the PDP.
 */
async function fetchVariationPrices(
  ids: number[]
): Promise<Record<number, VariationPrice>> {
  if (ids.length === 0) return {};
  const results = await getVariations(ids);
  const prices: Record<number, VariationPrice> = {};
  for (const v of results) {
    const parsed = parseInt(v.prices?.price ?? "", 10);
    const minor = Number.isFinite(parsed) ? parsed : 0;
    const regular = parseInt(v.prices?.regular_price ?? "", 10);
    prices[v.id] = {
      priceMinor: minor,
      regularPriceMinor: Number.isFinite(regular) && regular > minor ? regular : minor,
      // No price, the store says it cannot be bought, or we do not carry it:
      // never offered.
      available: minor > 0 && v.is_purchasable !== false && !NOT_CARRIED.has(v.id),
    };
  }
  return prices;
}

// ---------------------------------------------------------------------------
// Sorting
// ---------------------------------------------------------------------------

const CATEGORY_ORDER = new Map(CATEGORIES.map((c, i) => [c.slug, i]));

/**
 * Products that lead the catalog, in this order: GLP3-RT, then the Glow
 * blend. GLP1-SM was pinned second until 2026-12-15, when the owner asked for
 * it to move down; it now sits with its category. Keyed by product id, which
 * a slug edit in WooCommerce cannot change. Everything else follows by
 * category, then name.
 */
const PINNED_FIRST = new Map([630, 1849].map((id, i) => [id, i]));

function byCategoryThenName(a: Product, b: Product): number {
  const ap = PINNED_FIRST.get(a.productId) ?? PINNED_FIRST.size;
  const bp = PINNED_FIRST.get(b.productId) ?? PINNED_FIRST.size;
  if (ap !== bp) return ap - bp;
  const ai = CATEGORY_ORDER.get(a.categorySlug) ?? CATEGORIES.length;
  const bi = CATEGORY_ORDER.get(b.categorySlug) ?? CATEGORIES.length;
  if (ai !== bi) return ai - bi;
  return a.displayName.localeCompare(b.displayName);
}

/**
 * Products with a fixed place in the catalog, counted from 1 (owner request
 * 2026-12-15): GLP2-TZ is sixth and GLP1-SM is tenth. Keyed by product id.
 * They are lifted out of the sorted list and put back at their place, lowest
 * place first, so the rest keep their order around them. A place past the end
 * of a short catalog lands last.
 */
const FIXED_POSITION: ReadonlyArray<readonly [productId: number, place: number]> = [
  [638, 6], // GLP2-TZ
  [1022, 10], // GLP1-SM
];

function placeAtFixedPositions(sorted: Product[]): Product[] {
  const fixedIds = new Set(FIXED_POSITION.map(([id]) => id));
  const result = sorted.filter((p) => !fixedIds.has(p.productId));
  for (const [id, place] of [...FIXED_POSITION].sort((a, b) => a[1] - b[1])) {
    const product = sorted.find((p) => p.productId === id);
    if (product) result.splice(Math.min(place - 1, result.length), 0, product);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * The full mapped, categorized, variation-priced catalog: the pinned products
 * first, then by category order and display name. Memoized per request via React cache().
 */
export const getCatalog = cache(async (): Promise<Product[]> => {
  const all = await getProducts();
  // Sizes are priced first: whether a variable product lists depends on them.
  const variationPrices = await fetchVariationPrices(variationIdsOf(all));
  const raw = all.filter((p) => isListable(p, variationPrices));
  const coaMap = loadCoaMap();

  const products = raw.map((p) =>
    applyLocalContent(
      mapProduct(p, {
        variationPrices,
        coaMap,
        category: categoryForSlug(p.slug, p.id),
      })
    )
  );

  products.sort(byCategoryThenName);
  return placeAtFixedPositions(products);
});

/**
 * A single product by slug, via the same mapping path (variation prices + COA
 * enrichment + taxonomy). Returns null when the slug resolves to nothing.
 */
export const getProductBySlug = cache(async (slug: string): Promise<Product | null> => {
  let raw: StoreApiProduct;
  try {
    raw = await getProduct(slug);
  } catch (err) {
    if (err instanceof StoreApiError && err.status === 404) return null;
    throw err;
  }

  const variationPrices =
    raw.type === "variable" && Array.isArray(raw.variations)
      ? await fetchVariationPrices(raw.variations.map((v) => v.id))
      : {};

  return applyLocalContent(
    mapProduct(raw, {
      variationPrices,
      coaMap: loadCoaMap(),
      category: categoryForSlug(raw.slug, raw.id),
    })
  );
});

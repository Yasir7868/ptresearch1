/**
 * lib/woo/local-content.ts — SERVER-ONLY. What this site supplies on top of
 * the WooCommerce catalog record, applied to every mapped product:
 *
 *   1. DESCRIPTION. The product-specific scientific description from
 *      content/product-descriptions.ts replaces the store's template sentence,
 *      with the form-and-amount line built from the catalog's own sizes.
 *
 *   2. IMAGES. The vial photograph is served from this site
 *      (public/product-vials/<productId>.webp) rather than fetched from the
 *      WordPress host on every image request — the shared host answers
 *      sporadically, which left product pages with empty image frames. The
 *      copy is used only while the store still points at the image it was
 *      made from (content/vial-sources.json, written by `npm run vials:sync`):
 *      replace a product's image in WooCommerce and the site shows the new
 *      one, from the store, until the next sync brings it back here. The
 *      gallery's second image is the page-1 render of THE PRODUCT'S OWN purity
 *      certificate (content/coa-map.json + coa-thumbs.json), not whatever
 *      certificate image the store attached to the product: two products
 *      carried another product's certificate. A product with no certificate of
 *      its own shows the vial only. A blend whose record lists
 *      `componentThumbs` also shows the certificate's page for each further
 *      compound.
 *
 * Adding a product in WooCommerce, or changing a product's image there: run
 * `npm run vials:sync` and commit (the site uses the store's image until
 * then). A new product also needs its description in product-descriptions.ts.
 */

import "server-only";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Product, ProductImage, RichParagraph } from "./types";
import { compliance } from "@/content/compliance";
import {
  LYOPHILIZED_FORM,
  productDescriptions,
} from "@/content/product-descriptions";
import { getCoaRecord } from "@/components/pdp/coa-data";
import vialSources from "@/content/vial-sources.json";

/** productId → the store image URL its self-hosted copy was made from. */
const VIAL_SOURCES: Record<string, string | undefined> = vialSources;

/** "10mg", "10mg and 20mg", "10mg, 20mg and 30mg". */
function listSizes(sizes: string[]): string {
  if (sizes.length <= 1) return sizes[0] ?? "";
  return `${sizes.slice(0, -1).join(", ")} and ${sizes[sizes.length - 1]}`;
}

/** The sizes the catalog sells this product in, in store order. */
function sizesOf(product: Product): string[] {
  if (product.variations && product.variations.length > 0) {
    return product.variations.map((v) => v.size).filter(Boolean);
  }
  return product.size ? [product.size] : [];
}

/** "Supplied as a lyophilized powder for laboratory research, 10mg per vial." */
export function formSentence(product: Product): string {
  const sizes = sizesOf(product);
  if (sizes.length === 0) return `${LYOPHILIZED_FORM}.`;
  if (sizes.length === 1) return `${LYOPHILIZED_FORM}, ${sizes[0]} per vial.`;
  return `${LYOPHILIZED_FORM}, in ${listSizes(sizes)} vials.`;
}

function withDescription(product: Product): Product {
  const entry = productDescriptions[product.productId];
  if (!entry) return product;

  const name = product.displayName;
  const what = entry.what.replaceAll("{name}", name);
  const research = entry.research.replaceAll("{name}", name);
  const form = formSentence(product);

  const summary: RichParagraph[] = [
    [{ text: what, strong: false }],
    [{ text: form, strong: false }],
    [{ text: research, strong: false }],
    [{ text: compliance.productRuoLine, strong: true }],
  ];

  return {
    ...product,
    summary,
    // bullets[0] feeds the meta description and JSON-LD: lead with what the
    // compound is and its form.
    bullets: [`${what} ${form}`, research, compliance.productRuoLine],
  };
}

const vialCache = new Map<number, string | null>();

/** The self-hosted vial image for a product, if one has been added. */
function localVial(productId: number): string | null {
  const cached = vialCache.get(productId);
  if (cached !== undefined) return cached;
  const rel = `/product-vials/${productId}.webp`;
  const found = existsSync(join(process.cwd(), "public", rel)) ? rel : null;
  vialCache.set(productId, found);
  return found;
}

function withImages(product: Product): Product {
  const storeVial = product.images[0];
  const local = localVial(product.productId);

  // The copy is current when the store still points at the image it was made
  // from. A product with no record predates the sync and keeps its copy.
  const recorded = VIAL_SOURCES[String(product.productId)];
  const localIsCurrent = !storeVial || recorded === undefined || recorded === storeVial.src;

  const images: ProductImage[] = [];
  if (local && localIsCurrent) {
    images.push({ src: local, alt: storeVial?.alt || product.displayName });
  } else if (storeVial) {
    images.push(storeVial);
  }

  const coa = getCoaRecord(product.productId);
  if (coa?.thumb) {
    images.push({
      src: coa.thumb,
      alt: `${product.displayName} purity certificate${coa.batchRef ? `, lot ${coa.batchRef}` : ""}`,
    });
    // A blend: the certificate's page for each further compound follows.
    for (const part of coa.componentThumbs ?? []) {
      images.push({
        src: part.src,
        alt: `${product.displayName} purity certificate, ${part.name}`,
      });
    }
  }

  return { ...product, images };
}

/** Apply this site's descriptions and images to a mapped catalog product. */
export function applyLocalContent(product: Product): Product {
  return withImages(withDescription(product));
}

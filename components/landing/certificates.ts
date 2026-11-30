/**
 * certificates — the published purity certificates, joined to the catalog.
 *
 * One reader for content/coa-map.json on the homepage: the hero proof card,
 * the COA section's batch card and the certificate rail all show the same
 * record for a product. REAL data only — a product without a batch label, a
 * parseable purity and a certificate file yields nothing, never a placeholder.
 *
 * Names come from the catalog (`displayName`, GLP-coded by the mapper); the
 * map's own keys and filenames are never shown.
 */

import type { Product } from "@/lib/woo/types";
import { DISPLAY_NAME_OVERRIDES } from "@/lib/woo/mapper";
import coaMapRaw from "@/content/coa-map.json";
import coaThumbsRaw from "@/content/coa-thumbs.json";
import { formatPurity, purityValue } from "@/components/catalog/format";

interface CoaRecord {
  label?: string;
  purity?: string;
  coaUrl?: string;
  productId?: number;
}

export interface Certificate {
  product: Product;
  /** Display name with the simple product's size, e.g. "GHK-Cu 50mg". */
  name: string;
  /** Batch label as printed on the certificate, e.g. "PTR-9372216-P". */
  lot: string;
  /** "99.58%". */
  purity: string;
  /** 99.58 — for the lowest / highest summary. */
  value: number;
  /** The certificate PDF. */
  coaUrl: string;
  /** Page 1 of that PDF as an image, where one was rendered. */
  thumb?: string;
}

const coaThumbs = coaThumbsRaw as Record<string, string>;

/**
 * GLP-coded products (PRODUCT.md hard rule 1). The lab prints the compound's
 * expanded name on the certificate itself, so page 1 of these PDFs is never
 * shown as an image — the record still counts, and the card's text (coded
 * name, batch, purity) and link to the PDF are unaffected.
 */
const NO_PAGE_IMAGE = new Set<number>([
  ...Object.keys(DISPLAY_NAME_OVERRIDES).map(Number),
  630, // GLP3-RT
]);

/** The certificate coa-map.json holds for this product, if any. */
export function certificateFor(product: Product): Certificate | null {
  for (const [key, raw] of Object.entries(
    coaMapRaw as Record<string, unknown>
  )) {
    if (key.startsWith("_")) continue;
    const record = raw as CoaRecord;
    if (record.productId !== product.productId && key !== product.slug) continue;
    const purity = formatPurity(record.purity);
    const value = purityValue(record.purity);
    const coaUrl = record.coaUrl ?? product.coaUrl;
    if (!record.label || !purity || value === null || !coaUrl) return null;
    return {
      product,
      name: [product.displayName, product.size].filter(Boolean).join(" "),
      lot: record.label,
      purity,
      value,
      coaUrl,
      thumb: NO_PAGE_IMAGE.has(product.productId)
        ? undefined
        : (coaThumbs[key] ?? coaThumbs[product.slug]),
    };
  }
  return null;
}

/** Every catalog product with a published certificate, in catalog order. */
export function publishedCertificates(products: Product[]): Certificate[] {
  return products
    .map(certificateFor)
    .filter((c): c is Certificate => c !== null);
}

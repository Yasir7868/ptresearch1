/**
 * content/coa-list.ts — the product list on the /coa page, in page order.
 *
 * - The row is labelled with the name the product is SOLD under: the page
 *   prints the catalog's display name for the row's product id (processor
 *   review 2026-11-30: certificate names must match the site's product
 *   names). `name` here is only the fallback when the catalog is unreachable.
 * - The purity PDF is the product's certificate in coa-map.json unless
 *   `purityUrl` is given (rows the official set does not cover).
 * - A row without `endotoxinUrl` shows only the Purity button, as live.
 * - `image` is only needed for a row the catalog does not sell.
 * - `purityParts` names the compounds of a blend whose purity PDF carries one
 *   report per compound, with the PDF page each report starts on. The panel
 *   then offers one tab per compound, so every component is in view, not just
 *   the one on page 1. Check the page numbers against the PDF itself.
 *
 * - `puritySizes` lists a sized product's purity certificates, one per vial
 *   size, each with its own lot number. The panel shows the certificate of
 *   the size picked in its Size picker (the first one until a size is
 *   picked), and the page search finds the row by any of the lot numbers.
 *   `size` must match the catalog's size term ("20mg").
 *
 * Every PDF is self-hosted under /coas/ (GLP files renamed to coded form).
 * A button must open that product's own report, so a row links an endotoxin
 * file only when the file is for that product. Removed 2026-12 for that
 * reason: the CJC-IPAMORELIN row's endotoxin link (the file was a
 * Cagrilintide report), the Glutathione row's (it was the GHK-Cu report), and
 * the whole AOD-9604 row (not sold here, and its purity file was a Hexarelin
 * report). Add them back only with the matching certificate.
 * Prices, sizes and cart ids come from the live catalog, not from here.
 */

export interface CoaListEntry {
  name: string;
  /** WooCommerce product id (joins the catalog and coa-map.json). */
  productId: number;
  purityUrl?: string;
  endotoxinUrl?: string;
  image?: string;
  purityParts?: CoaPart[];
  puritySizes?: CoaSizeCert[];
}

export interface CoaSizeCert {
  /** Vial size as the catalog names it, e.g. "20mg". */
  size: string;
  url: string;
  /** Lot number printed on the certificate. */
  batch: string;
}

export interface CoaPart {
  /** Compound name as printed on the certificate. */
  name: string;
  /** 1-based page of the purity PDF where this compound's report starts. */
  page: number;
}

export const coaList: CoaListEntry[] = [
  {
    name: "GLP3-RT",
    productId: 630,
    // One purity certificate per vial size. 10mg is the coa-map.json record
    // (analysis 07/11/2026); 20/30/50mg were supplied 2026-12-11 (analysis
    // 12/04/2026).
    puritySizes: [
      { size: "10mg", url: "/coas/PTR-2117436-P-GLP3-RT-purity.pdf", batch: "PTR-2117436-P" },
      { size: "20mg", url: "/coas/DPS-1806520-GLP3-RT-20mg-purity.pdf", batch: "DPS-1806520" },
      { size: "30mg", url: "/coas/DPS-1112357-GLP3-RT-30mg-purity.pdf", batch: "DPS-1112357" },
      { size: "50mg", url: "/coas/DPS-9731978-GLP3-RT-50mg-purity.pdf", batch: "DPS-9731978" },
    ],
    endotoxinUrl: "/coas/PTR-4311595-GLP3-RT-Endotoxin.pdf",
  },
  { name: "GLP1-SM", productId: 1022, endotoxinUrl: "/coas/PTR-4193082-GLP1-SM-Endotoxin.pdf" },
  { name: "GLP2-TZ", productId: 638, endotoxinUrl: "/coas/PTR-2715732-GLP2-TZ-Endotoxin.pdf" },
  { name: "BPC-157", productId: 654, endotoxinUrl: "/coas/PTR-3664990-BPC-157-Endotoxin.pdf" },
  { name: "TB-500", productId: 655, endotoxinUrl: "/coas/PTR-4131262-TB-500-Endotoxin.pdf" },
  {
    // Not in the official 2026-07 set; the live page links this older cert,
    // and coa-map.json carries the same file for the product and Bulk pages.
    name: "BPC-157 + TB-500 Combo",
    productId: 653,
    purityUrl: "/coas/BPC-157-TB-500-Purity.pdf",
    // A blend: the certificate reports each compound on its own pages.
    purityParts: [
      { name: "BPC-157", page: 1 },
      { name: "TB-500", page: 3 },
    ],
    endotoxinUrl: "/coas/PTR-3250919-BPC-157-TB-500-Endotoxin.pdf",
  },
  { name: "Ipamorelin", productId: 652, endotoxinUrl: "/coas/PTR-6410665-Ipamorelin-Endotoxin.pdf" },
  // Endotoxin certificate still needed from the client for this product.
  { name: "CJC-IPAMORELIN", productId: 651 },
  { name: "GHK-Cu", productId: 656, endotoxinUrl: "/coas/PTR-4999451-GHK-Cu-Endotoxin.pdf" },
  // Endotoxin certificate still needed from the client for this product.
  { name: "Glutathione", productId: 659 },
  { name: "MOTS-C", productId: 644, endotoxinUrl: "/coas/PTR-8553761-MOTS-c-Endotoxin.pdf" },
  { name: "NAD+", productId: 648, endotoxinUrl: "/coas/PTR-2176797-NAD-Endotoxin.pdf" },
  { name: "Melanotan II", productId: 629 },
  { name: "DSIP", productId: 647 },
  { name: "KPV / BPC-157 / TB-500 / GHK-Cu Blend", productId: 658 },
  { name: "BPC-157 / TB-500 / GHK-Cu Blend", productId: 1849 },
  { name: "Tesamorelin", productId: 3323 },
  { name: "Semax", productId: 642, endotoxinUrl: "/coas/PTR-8837484-Semax-Endotoxin.pdf" },
  { name: "Selank", productId: 643, endotoxinUrl: "/coas/PTR-9715345-Selank-Endotoxin.pdf" },
];

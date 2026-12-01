#!/usr/bin/env node
/**
 * scripts/sync-vials.mjs — refresh the self-hosted product photographs from
 * WooCommerce. Run: npm run vials:sync
 *
 * For every product in the catalog it downloads the product's FIRST image
 * from the WordPress install, converts it to WebP (max 1024px wide) and
 * writes public/product-vials/<productId>.webp. The store URL each copy was
 * made from is recorded in content/vial-sources.json.
 *
 * Why the record matters: lib/woo/local-content.ts serves the local copy only
 * while the store still points at the image it was copied from. Replace a
 * product's image in WooCommerce and the site shows the new one straight away
 * (from the store); running this script afterwards brings it back onto this
 * site's own hosting. Commit the changed files.
 *
 * Check each new photograph before committing: the vial label must read
 * "Research Use Only" (payment-processor requirement, see PRODUCT.md).
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = join(root, "public", "product-vials");
const MANIFEST = join(root, "content", "vial-sources.json");
const WP_ORIGIN = (
  process.env.WP_ORIGIN ?? "https://desired-mediumaquamarine-ostrich-84.hostingersite.com"
).replace(/\/+$/, "");
const MAX_WIDTH = 1024;

async function fetchWithRetry(url, tries = 4) {
  let lastError;
  for (let attempt = 1; attempt <= tries; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      if (res.ok) return res;
      lastError = new Error(`HTTP ${res.status}`);
    } catch (err) {
      lastError = err;
    }
    await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
  }
  throw lastError;
}

async function catalog() {
  const products = [];
  for (let page = 1; ; page++) {
    const res = await fetchWithRetry(
      `${WP_ORIGIN}/wp-json/wc/store/v1/products?per_page=100&page=${page}`
    );
    const batch = await res.json();
    if (!Array.isArray(batch) || batch.length === 0) break;
    products.push(...batch);
    if (batch.length < 100) break;
  }
  return products;
}

let previous = {};
try {
  previous = JSON.parse(await readFile(MANIFEST, "utf8"));
} catch {
  // First run: no record yet.
}

await mkdir(OUT_DIR, { recursive: true });
const manifest = {};
const force = process.argv.includes("--force");
let updated = 0;
let failed = 0;

for (const product of await catalog()) {
  const src = product.images?.[0]?.src;
  if (!src) continue;
  const id = String(product.id);

  if (!force && previous[id] === src) {
    manifest[id] = src;
    continue;
  }
  try {
    const res = await fetchWithRetry(src);
    const input = Buffer.from(await res.arrayBuffer());
    const output = await sharp(input)
      .resize({ width: MAX_WIDTH, withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
    await writeFile(join(OUT_DIR, `${id}.webp`), output);
    manifest[id] = src;
    updated++;
    console.log(`updated  ${id}  ${product.name}`);
  } catch (err) {
    // Keep whatever was recorded before, so the site keeps its current image.
    if (previous[id]) manifest[id] = previous[id];
    failed++;
    console.error(`FAILED   ${id}  ${product.name}: ${err?.message ?? err}`);
  }
}

const sorted = Object.fromEntries(
  Object.entries(manifest).sort(([a], [b]) => Number(a) - Number(b))
);
await writeFile(MANIFEST, `${JSON.stringify(sorted, null, 2)}\n`);
console.log(`\n${updated} updated, ${failed} failed, ${Object.keys(sorted).length} recorded.`);
if (failed > 0) process.exitCode = 1;

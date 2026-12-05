import type { NextConfig } from "next";
import fs from "node:fs";
import path from "node:path";

/**
 * This repo is frequently checked out as a git WORKTREE whose `node_modules` is
 * a RELATIVE symlink into a sibling checkout (a single shared install — same
 * deps, no duplicate). Turbopack refuses symlinks that escape the project root
 * ("Symlink node_modules is invalid, it points out of the filesystem root"), so
 * when that symlink is present we raise the Turbopack workspace root to the
 * shared parent directory, which contains both checkouts. Production (a real
 * node_modules directory) keeps Turbopack's default root — this branch never
 * fires there.
 */
function sharedWorkspaceRoot(): string | undefined {
  try {
    const nm = path.join(process.cwd(), "node_modules");
    if (fs.lstatSync(nm).isSymbolicLink()) {
      return path.resolve(process.cwd(), "..");
    }
  } catch {
    // node_modules missing/unreadable — leave the default root.
  }
  return undefined;
}

const turbopackRoot = sharedWorkspaceRoot();

/** Host of the WordPress/WooCommerce install. Same default as lib/woo/store-api.ts. */
const wpHostname = new URL(
  process.env.WP_ORIGIN ||
    "https://desired-mediumaquamarine-ostrich-84.hostingersite.com"
).hostname;

const nextConfig: NextConfig = {
  ...(turbopackRoot ? { turbopack: { root: turbopackRoot } } : {}),
  // The catalog is prerendered from the live WooCommerce Store API on shared
  // hosting, which returns sporadic 500s under bursts. Keep static generation
  // to few workers AND few pages in flight per worker; the Store API client
  // also retries transient 5xx with backoff.
  experimental: { cpus: 2, staticGenerationMaxConcurrency: 2 },
  images: {
    // Product/category imagery is served from the live WooCommerce store.
    // Next 16: `images.domains` is deprecated — remotePatterns only.
    remotePatterns: [
      // The WordPress install the catalog is read from (WP_ORIGIN). Since
      // 2026-12-01 it is no longer on ptresearch.shop, which serves this app.
      {
        protocol: "https",
        hostname: wpHostname,
        pathname: "/**",
      },
      // Image URLs typed into content files before the move still point here.
      {
        protocol: "https",
        hostname: "ptresearch.shop",
        pathname: "/**",
      },
    ],
  },
  /**
   * Gift cards are no longer sold (processor review 2026-12). Every URL the
   * gift card ever had, here or on the live store, lands on the catalog.
   */
  async redirects() {
    return [
      { source: "/gift-card", destination: "/catalog", permanent: false },
      { source: "/digtal-gift-card", destination: "/catalog", permanent: false },
      {
        source: "/product/pt-research-digital-gift-card",
        destination: "/catalog",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;

"use client";

/**
 * FilterGrid — the client half of the catalog: sticky hairline filter bar
 * (search + sort) above a 2-up (3-up ≥lg) grid of specimen-plate
 * ProductCards (D3 "Reference Grade").
 *
 * - Server pages fetch getCatalog() once and pass plain Product[] down.
 * - No category tabs (processor review 2026-12: the separate supplies tab
 *   came off; bacteriostatic water is listed in the grid with every other
 *   product). Search matches name/SKU, case-insensitive.
 * - Grid: 1-up mobile / 2-up tablet / 3-up desktop with gaps that let the
 *   soft cards breathe (their shadows need the negative space). Rows stretch,
 *   so every card in a row is the same height and the buy controls align.
 * - Entrance: cards fade + rise with a short row stagger as they enter the
 *   viewport (REFERENCE_EASE, ~70ms). Keys are stable (productId), so cards
 *   that survive a filter/sort change never re-animate — only newly added
 *   cards fade in. Respects prefers-reduced-motion (opacity only).
 *
 * Restyle notes (soft pass 2026-07): inputs are 10px radius (DESIGN §4 soft
 * scale); green is the sole interactive color on paper. Amber never appears
 * as text here.
 *
 * Sticky offset: the Header is `sticky top-0` at 56px on phones and 68px from
 * md, so this bar pins at the same stops with a lower z-index (header z-40,
 * bar z-30).
 *
 * `?q=` (the header search) seeds the search box via UrlQuerySync.
 */

import { Suspense, useCallback, useMemo, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { SearchIcon } from "lucide-react";
import type { Product } from "@/lib/woo/types";
import { REFERENCE_EASE } from "@/components/motion/InkWipe";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { catalogPage } from "@/content/site-copy";
import { ProductCard } from "./ProductCard";
import { UrlQuerySync } from "./UrlQuerySync";
import { purityValue } from "./format";

type SortKey = "default" | "name-asc" | "price-asc" | "price-desc" | "purity-desc";

// Price sorts use the live WooCommerce labels; name and purity sorts have no
// live counterpart and follow the same "Sort by …" pattern.
const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  // The catalog's own order (lib/woo/catalog.ts): pinned products first.
  { value: "default", label: catalogPage.sortDefault },
  { value: "name-asc", label: "Sort by name" },
  { value: "price-asc", label: catalogPage.sortByPriceAsc },
  { value: "price-desc", label: catalogPage.sortByPriceDesc },
  { value: "purity-desc", label: "Sort by purity" },
];

export function FilterGrid({ products }: { products: Product[] }) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("default");
  const reduced = useReducedMotion();

  const filtered = useMemo(() => {
    let list = products;
    const q = query.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (p) =>
          p.displayName.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q)
      );
    }
    const sorted = [...list];
    switch (sort) {
      case "default":
        break;
      case "name-asc":
        sorted.sort((a, b) => a.displayName.localeCompare(b.displayName));
        break;
      case "price-asc":
        sorted.sort((a, b) => a.priceMinor - b.priceMinor);
        break;
      case "price-desc":
        sorted.sort((a, b) => b.priceMinor - a.priceMinor);
        break;
      case "purity-desc":
        sorted.sort((a, b) => {
          const pa = purityValue(a.purity);
          const pb = purityValue(b.purity);
          if (pa === null && pb === null)
            return a.displayName.localeCompare(b.displayName);
          if (pa === null) return 1;
          if (pb === null) return -1;
          return pb - pa;
        });
        break;
    }
    return sorted;
  }, [products, query, sort]);

  // A search from the header (/catalog?q=…) seeds the search box.
  const applyUrlQuery = useCallback((q: string) => {
    setQuery(q);
  }, []);

  const hasActiveFilter = query.trim() !== "";

  function resetFilters() {
    setQuery("");
  }

  return (
    <section>
      <Suspense fallback={null}>
        <UrlQuerySync onQuery={applyUrlQuery} />
      </Suspense>

      {/* ── Sticky filter bar ──────────────────────────────────────────── */}
      <div className="hairline-y sticky top-14 z-30 bg-bg md:top-[68px]">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 md:px-6 lg:flex-row lg:items-center lg:gap-6">
          <div className="flex w-full items-center gap-3">
            {/* Search — soft 10px input (matches the ui/* control radius) */}
            <div className="relative flex-1 lg:max-w-sm">
              <SearchIcon
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-ink-muted"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={catalogPage.searchPlaceholder}
                aria-label={catalogPage.searchPlaceholder}
                className="h-10 w-full rounded-lg border border-hairline bg-surface pr-3 pl-9 text-[16px] md:h-9 md:text-[13px] text-ink transition-colors placeholder:text-ink-muted/70 focus:border-green focus:outline-none"
              />
            </div>

            {/* Sort */}
            <Select value={sort} onValueChange={(v) => setSort(v as SortKey)}>
              <SelectTrigger
                aria-label="Sort products"
                className="h-10 shrink-0 border-hairline bg-surface text-[12px] md:h-9 font-medium text-ink"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper" align="end" sideOffset={4}>
                {SORT_OPTIONS.map((o) => (
                  <SelectItem
                    key={o.value}
                    value={o.value}
                    className="text-[12px]"
                  >
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Live result count, in the live store's own words. */}
            <span
              aria-live="polite"
              className="hidden text-[11px] whitespace-nowrap text-ink-muted lg:inline"
            >
              {catalogPage.resultCount(filtered.length)}
            </span>
          </div>
        </div>
      </div>

      {/* ── Specimen-plate grid ────────────────────────────────────────── */}
      <div className="mx-auto max-w-7xl px-4 py-6 md:px-6 md:py-16">
        {filtered.length > 0 ? (
          <ul className="grid grid-cols-2 gap-x-3 gap-y-7 sm:gap-x-6 sm:gap-y-10 md:gap-x-8 md:gap-y-12 lg:grid-cols-3">
            {filtered.map((p, i) => (
              <motion.li
                key={p.productId}
                /* min-w-0: grid items default to min-width:auto — long
                   SKUs/labels would widen the track past the viewport.
                   h-full: let each plate fill the row so the buy controls
                   align even where a compound name wraps to two lines. */
                className="h-full min-w-0"
                initial={{ opacity: 0, y: reduced ? 0 : 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "0px 0px -8% 0px" }}
                transition={{
                  duration: 0.5,
                  ease: REFERENCE_EASE,
                  delay: (i % 3) * 0.07,
                }}
              >
                <ProductCard product={p} />
              </motion.li>
            ))}
          </ul>
        ) : (
          <div className="soft-card mx-auto max-w-2xl px-6 py-16 text-center">
            <p className="mx-auto max-w-md text-[15px] leading-relaxed text-ink-muted">
              {catalogPage.noResults}
            </p>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={resetFilters}
                className="mt-6 text-[12px] font-medium tracking-[0.12em] text-green uppercase transition-colors hover:text-green-deep"
              >
                Clear filters
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

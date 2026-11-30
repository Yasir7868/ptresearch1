"use client";

/**
 * FloatingShop — phones only: a "Shop now" pill pinned to the bottom of the
 * homepage once the hero's own CTA has scrolled away (owner request
 * 2026-12-01), so the catalog is always one tap off on a long page.
 *
 * It yields the bottom edge: gone while anything is in the cart (the savings
 * bar sits there), and near the end of the page, where the closing band has
 * its own catalog button. Decorative duplication of links the page already
 * has, so it is skipped by the tab order's first pass only in the sense that
 * it appears late — it is a normal link.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { useCartOptional } from "@/lib/cart";
import { redesignHome } from "@/content/site-copy";
import { cn } from "@/lib/utils";

/** Roughly the hero's height on a phone. */
const SHOW_AFTER_PX = 640;
/** Closing band + footer. */
const HIDE_BEFORE_END_PX = 760;

export function FloatingShop() {
  const [on, setOn] = useState(false);
  const cart = useCartOptional();
  const hasItems = (cart?.count ?? 0) > 0;

  useEffect(() => {
    const update = () => {
      const y = window.scrollY;
      const end =
        document.documentElement.scrollHeight - window.innerHeight - y;
      setOn(y > SHOW_AFTER_PX && end > HIDE_BEFORE_END_PX);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  const visible = on && !hasItems;

  return (
    <Link
      href="/catalog"
      aria-hidden={!visible}
      tabIndex={visible ? 0 : -1}
      className={cn(
        "neon-cta fixed bottom-[calc(18px+env(safe-area-inset-bottom))] left-1/2 z-40 inline-flex h-11 -translate-x-1/2 items-center gap-2 rounded-full px-6 text-[12.5px] font-extrabold tracking-[0.1em] whitespace-nowrap text-white uppercase transition-[opacity,translate] duration-300 hover:text-white motion-reduce:transition-none md:hidden",
        visible
          ? "translate-y-0 opacity-100"
          : "pointer-events-none translate-y-3 opacity-0"
      )}
    >
      {redesignHome.floatingShop} <span aria-hidden="true">→</span>
    </Link>
  );
}

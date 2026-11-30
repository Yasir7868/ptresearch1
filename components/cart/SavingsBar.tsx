"use client";

/**
 * SavingsBar — the pill pinned to the bottom of the screen once the cart has
 * earned a free gift: how many free items are in the cart and what the order
 * is saving. Tapping it opens the cart drawer; the round button hides it.
 *
 * THE FIGURE IS COUNTED, NOT TYPED: the gifts' catalog list prices
 * (useCart().giftValueMinor) plus whatever discount the cart has earned
 * (a promo code or bulk pricing). No gift in the cart, no bar.
 *
 * Hiding is per cart state: it stays hidden until the cart changes, then
 * returns — the saving it reports is no longer the one that was dismissed.
 *
 * Not shown where the bottom edge is already spoken for or the same facts
 * are on screen: product pages (the sticky add-to-cart bar), /cart and
 * /checkout (the gift block and totals), and the order confirmation.
 */

import { useState } from "react";
import { usePathname } from "next/navigation";
import { XIcon } from "lucide-react";
import { useCart } from "@/lib/cart";
import { giftCopy } from "@/content/site-copy";
import { requestCartDrawerOpen } from "@/components/cart/drawer-events";
import { formatMinor } from "@/components/checkout/money";

const copy = giftCopy.bar;

const HIDDEN_ON = ["/product/", "/cart", "/checkout", "/order-received"];

export function SavingsBar() {
  const pathname = usePathname();
  const { gifts, giftValueMinor, totals, count } = useCart();
  const savings = giftValueMinor + totals.discount;
  // The cart state the bar was last dismissed in.
  const [dismissed, setDismissed] = useState<string | null>(null);
  const state = `${count}:${gifts.length}:${savings}`;

  if (gifts.length === 0 || dismissed === state) return null;
  if (HIDDEN_ON.some((prefix) => pathname.startsWith(prefix))) return null;

  return (
    <div className="savings-bar-in pointer-events-none fixed inset-x-0 bottom-0 z-40 flex items-center justify-center gap-2.5 px-3 pb-[max(12px,env(safe-area-inset-bottom))] font-manrope leading-[normal]">
      <button
        type="button"
        aria-label={copy.dismiss}
        onClick={() => setDismissed(state)}
        className="pointer-events-auto flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-full border border-rule bg-white text-navy-ink shadow-[0_8px_24px_rgba(11,27,51,.18)] transition-colors hover:border-navy"
      >
        <XIcon aria-hidden="true" className="size-4" />
      </button>

      <button
        type="button"
        onClick={requestCartDrawerOpen}
        aria-label={`${copy.title(gifts.length)}. ${copy.savings(
          formatMinor(savings, totals.currencyMinorUnit)
        )}. ${copy.open}`}
        className="pointer-events-auto flex min-w-0 cursor-pointer items-center gap-3 rounded-full bg-[linear-gradient(90deg,#157a43,#1f9d57)] py-1.5 pr-6 pl-1.5 text-left text-white shadow-[0_10px_30px_rgba(21,122,67,.45)] transition-[filter] hover:brightness-110 sm:pr-8"
      >
        <span className="flex size-12 shrink-0 flex-col items-center justify-center rounded-full bg-white text-ok">
          <span className="text-[15px] leading-none font-extrabold tabular-nums">
            {copy.count(gifts.length)}
          </span>
          <span className="mt-0.5 text-[8px] leading-none font-extrabold tracking-[0.1em] uppercase">
            {copy.countLabel}
          </span>
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[15px] leading-tight font-extrabold sm:text-[16px]">
            {copy.title(gifts.length)}
          </span>
          <span className="block text-[13px] leading-tight text-white/85 tabular-nums">
            {copy.savings(formatMinor(savings, totals.currencyMinorUnit))}
          </span>
        </span>
      </button>
    </div>
  );
}

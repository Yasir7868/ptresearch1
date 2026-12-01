"use client";

/**
 * GiftLines — the included gifts the cart has earned, and the next one within
 * reach. One block for the cart drawer, /cart and the checkout summary, so
 * the three can never disagree about what ships.
 *
 * The lines are read-only on purpose: a gift is derived from the paid lines
 * (lib/gifts.ts), so there is nothing to remove or step — it leaves when the
 * order drops under its threshold. The server adds the same gifts to the
 * stored order (lib/orders/price.ts).
 *
 * Renders nothing when there is no gift to show and none to work toward.
 * D3 tokens, like the cart surfaces it sits in.
 */

import Image from "next/image";
import { useCart } from "@/lib/cart";
import { giftCopy } from "@/content/site-copy";
import { formatMinor } from "@/components/checkout/money";
import { cn } from "@/lib/utils";

export function GiftLines({ className }: { className?: string }) {
  const { gifts, nextGift, totals } = useCart();
  if (gifts.length === 0 && !nextGift) return null;

  return (
    <section
      aria-label={giftCopy.heading}
      className={cn("rounded-xl border border-ok/30 bg-ok/[0.05] p-3", className)}
    >
      {gifts.length > 0 ? (
        <>
          <h3 className="micro-label text-ok">{giftCopy.heading}</h3>
          <ul className="mt-2 flex flex-col gap-2">
            {gifts.map((gift) => (
              <li key={gift.key} className="flex items-center gap-3">
                <div className="relative size-11 shrink-0 overflow-hidden rounded-lg border border-hairline/70 bg-surface">
                  {gift.image ? (
                    <Image
                      src={gift.image}
                      alt=""
                      fill
                      sizes="44px"
                      className="object-cover"
                    />
                  ) : null}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] leading-tight font-semibold text-ink">
                    {gift.name}
                  </p>
                  {gift.dose ? (
                    <p className="micro-label mt-0.5">{gift.dose}</p>
                  ) : null}
                </div>
                <span className="data-num text-[13px] font-semibold text-ok">
                  {giftCopy.included}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {nextGift ? (
        <p
          className={cn(
            "text-[12px] leading-relaxed text-ink-muted",
            gifts.length > 0 && "mt-2.5 border-t border-ok/20 pt-2.5"
          )}
        >
          {giftCopy.next(
            formatMinor(nextGift.remainingMinor, totals.currencyMinorUnit),
            nextGift.name
          )}
        </p>
      ) : null}
    </section>
  );
}

"use client";

/**
 * AnnouncementBar — the slim navy research bar above the header (2026-09 CRO
 * redesign, DESIGN.md §0).
 *
 * - Homepage: the design's line — "FOR RESEARCH USE ONLY · 2-DAY SHIPPING ·
 *   FREE SHIPPING $200+" (compliance.ruoStrip + brandConfig.promos).
 * - Every other page: the live PT25 promo banner — "LIMITED OFFER", "USE
 *   CODE: PT25", "25% off all Research Compounds", "Shop Now", same bar.
 *
 * ONE ROW ON PHONES. Both lines are too long for a 390px screen and wrapped
 * to two rows (owner request 2026-09-28), so the phone row is a fixed height.
 * - Homepage (owner request 2026-12-01): the whole line runs right-to-left as
 *   a ticker — RUO strip first, then the sale and the shipping offers, so
 *   nothing is shortened — with a "Shop the sale" pill pinned at the right
 *   while the sale is on. The track holds the line twice and slides half its
 *   width (.bar-track, globals.css); prefers-reduced-motion parks it at the
 *   start, which is the RUO strip. The hero below repeats the RUO sentence.
 * - Other pages: the two halves of the PT25 line cycle every 4s, fading.
 * From md the whole line sits in one row as before.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { brandConfig } from "@/content/brand-config";
import { compliance } from "@/content/compliance";
import { redesignHome } from "@/content/site-copy";
import { D1_EASE } from "@/components/motion/FadeIn";

const { coupon, shippingSpeed, freeShipping } = brandConfig.promos;

/** The homepage line: the pinned RUO strip, then the offers that alternate. */
const HOME_PINNED = compliance.ruoStrip.toUpperCase();
const SHIPPING_OFFERS = [shippingSpeed.label, freeShipping.label];
// While the sale runs (heroPromo.enabled) it leads the offers. The phone row
// has room for the short form only; the hero under it carries the detail.
const { heroPromo } = redesignHome;
const HOME_OFFERS = [
  ...(heroPromo.enabled ? [heroPromo.barShort] : []),
  ...SHIPPING_OFFERS,
].map((part) => part.toUpperCase());
const HOME_PARTS = [
  HOME_PINNED,
  ...(heroPromo.enabled ? [heroPromo.bar] : []),
  ...SHIPPING_OFFERS,
].map((part) => part.toUpperCase());

const PROMO_PARTS = [
  `${coupon.badge} · ${coupon.codeLabel} ${coupon.code}`,
  coupon.detail,
];

const CYCLE_MS = 4000;

const BAR = "bg-navy font-manrope leading-[normal] text-white";
const LINE =
  "text-[11px] font-bold tracking-[0.14em] uppercase sm:text-[12px] sm:tracking-[0.18em]";

export function AnnouncementBar() {
  const isHome = usePathname() === "/";
  const parts = PROMO_PARTS;
  const [index, setIndex] = useState(0);
  const reduced = useReducedMotion();

  useEffect(() => {
    // No reset on route change: the render takes the index modulo the list
    // length, so a carried-over index is always in range.
    const id = setInterval(
      () => setIndex((i) => (i + 1) % parts.length),
      CYCLE_MS
    );
    return () => clearInterval(id);
  }, [parts.length]);

  return (
    <div className={BAR}>
      {/* md+: the whole line in one row */}
      <div
        className={`${LINE} mx-auto hidden max-w-[1240px] items-center justify-center gap-3 px-6 py-2 md:flex`}
      >
        {isHome ? (
          <>
            {/* The full sale line needs ~1100px; below xl the short form
                keeps the bar to one row. */}
            <span className="hidden xl:inline">{HOME_PARTS.join(" · ")}</span>
            <span className="xl:hidden">
              {[HOME_PINNED, ...HOME_OFFERS].join(" · ")}
            </span>
          </>
        ) : (
          <>
            <span className="whitespace-nowrap">{PROMO_PARTS[0]}</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">{PROMO_PARTS[1]}</span>
            <span aria-hidden="true">·</span>
            <Link
              href="/catalog"
              className="whitespace-nowrap text-white underline underline-offset-4 hover:text-haze-pale"
            >
              {coupon.cta}
            </Link>
          </>
        )}
      </div>

      {/* Phones, homepage: the full line as a ticker + the sale pill */}
      {isHome ? (
        <div className="flex h-9 items-center gap-2 pr-2.5 md:hidden">
          <p className="sr-only">{HOME_PARTS.join(" · ")}</p>
          <div
            aria-hidden="true"
            className="bar-fade min-w-0 flex-1 overflow-hidden"
          >
            <div className="bar-track flex w-max">
              {[0, 1].map((half) => (
                <span
                  key={half}
                  className={`${LINE} shrink-0 pr-8 whitespace-nowrap`}
                >
                  {HOME_PARTS.join("  ·  ")}
                </span>
              ))}
            </div>
          </div>
          {heroPromo.enabled ? (
            <Link
              href="/catalog"
              className="shrink-0 rounded-full bg-white px-2.5 py-[5px] text-[10px] font-extrabold tracking-[0.06em] whitespace-nowrap text-navy uppercase hover:text-cobalt"
            >
              {heroPromo.cta} <span aria-hidden="true">→</span>
            </Link>
          ) : null}
        </div>
      ) : null}

      {/* Phones, other pages: fixed 32px row, the offers cycle */}
      <div
        className={`relative h-8 items-center justify-center gap-2 overflow-hidden px-4 md:hidden ${isHome ? "hidden" : "flex"}`}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={index}
            className={`${LINE} whitespace-nowrap`}
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 1 } : { opacity: 0, y: -4 }}
            transition={{ duration: 0.35, ease: D1_EASE }}
          >
            {parts[index % parts.length]}
          </motion.span>
        </AnimatePresence>
      </div>
    </div>
  );
}

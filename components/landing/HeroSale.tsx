/**
 * HeroSale — the sale hero (heroPromo.enabled): the offer on the left, the
 * included bottles on the right, on a midnight field of drifting light. It
 * replaces the film hero while the offer runs; components/landing/Hero.tsx
 * is untouched and returns when the flag is off.
 *
 * Layout follows the promo-hero pattern this was asked to match: a row of
 * sale chips, a large offer headline, one short paragraph, the action, and
 * the bottles each tagged INCLUDED.
 *
 * THIS IS AN ADVERTISEMENT ONLY. Nothing here, in the cart or on the server
 * adds the bottles to an order (processor review 2026-12) — fulfilment packs
 * them with the shipment. Each bottle's size, photograph and list price are
 * read from the catalog. A bottle that is out of stock is not drawn; with
 * none to show, the page falls back to the standing hero (see heroSaleGifts).
 *
 * The bottles are the store's studio photographs, which sit on a white
 * sweep. Each stands on a white-to-ice plinth with `mix-blend-multiply`, so
 * the sweep disappears into the plinth and the bottle reads as standing on
 * it — no cut-out files to maintain.
 *
 * Motion is CSS only (globals.css, "Sale hero"): a staggered rise, a slow
 * bob per bottle, breathing light under each, an INCLUDED tag that pops and
 * glints. All of it stops under prefers-reduced-motion.
 * Server component.
 */

import type { CSSProperties } from "react";
import Image from "next/image";
import Link from "next/link";
import type { Product } from "@/lib/woo/types";
import { brandConfig } from "@/content/brand-config";
import { heroCopy, redesignHome } from "@/content/site-copy";
import { formatMinor } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Arrow, CONTAINER } from "./parts";

const copy = redesignHome.heroPromo;

/** Same window of the studio template the best-seller cards use. */
const VIAL_FRAME = {
  "--plate-zoom": 1.73,
  "--plate-zoom-y": "-1.1%",
} as CSSProperties;

/** Stagger step for the entrance, as the --d custom property. */
const delay = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

export interface SaleGift {
  product: Product;
  /** The offer's name for it ("Klow Blend"). */
  name: string;
  note?: string | undefined;
  /** The size that ships — a variation's for a variable product. */
  size: string;
  /** When it is included: "with every order" / "with orders of $150 or more". */
  condition: string;
  /** The same, for the bottle's label: "Every order" / "Orders $150+". */
  conditionShort: string;
  /** List price of that size, struck through on the bottle. */
  listPrice: string | null;
}

/**
 * The hero's bottles: heroPromo.gifts, in that order, joined to the catalog.
 * A product that is missing or out of stock is not shown.
 */
export function heroSaleGifts(products: Product[]): SaleGift[] {
  if (!copy.enabled) return [];
  return copy.gifts.flatMap(({ productId, variationId, name, note, condition, conditionShort }) => {
    const product = products.find((p) => p.productId === productId);
    if (!product || !product.isInStock) return [];
    const variation =
      variationId !== undefined
        ? product.variations?.find((v) => v.variationId === variationId)
        : undefined;
    if (variationId !== undefined && !variation) return [];
    const listMinor = variation
      ? variation.regularPriceMinor
      : product.kind === "simple"
        ? product.regularPriceMinor
        : null;
    return [
      {
        product,
        name,
        note,
        condition,
        conditionShort,
        size: variation ? variation.size : (product.size ?? ""),
        listPrice:
          listMinor !== null && listMinor > 0
            ? formatMinor(listMinor, product.currencyMinorUnit)
            : null,
      },
    ];
  });
}

function Bottle({ gift, index }: { gift: SaleGift; index: number }) {
  const image = gift.product.images[0];

  return (
    <li
      className={cn(
        "sale-bottle relative w-[42%] max-w-[158px] sm:max-w-[210px] lg:w-[214px] lg:max-w-none xl:w-[244px]",
        // The second bottle stands a step lower, so the pair reads as a
        // group rather than a grid.
        index % 2 === 1 && "mt-5 lg:mt-14"
      )}
      style={delay(350 + index * 160)}
    >
      {/* Light pooled under the bottle. */}
      <span
        aria-hidden="true"
        className="sale-halo absolute inset-x-[-12%] -bottom-6 h-24 rounded-[50%] bg-[radial-gradient(closest-side,rgba(127,179,255,.5),transparent)] blur-xl"
      />

      <Link
        href={`/product/${gift.product.slug}`}
        className={cn(
          "vial-float group relative block overflow-hidden rounded-[22px] border border-white/60 bg-[linear-gradient(180deg,#ffffff_0%,#ffffff_55%,var(--color-ice)_100%)] text-navy-ink shadow-[0_30px_70px_rgba(0,0,0,.45),0_0_0_1px_rgba(127,179,255,.18)] hover:text-navy-ink",
          index % 2 === 1 && "vial-float-2"
        )}
      >
        <div className="relative aspect-[360/450] overflow-hidden">
          {image ? (
            <Image
              src={image.src}
              alt={image.alt || gift.name}
              fill
              priority
              sizes="(min-width: 1024px) 480px, 60vw"
              className="plate-zoom object-cover mix-blend-multiply"
              style={VIAL_FRAME}
            />
          ) : null}
        </div>

        <span
          className="sale-tag absolute top-3 left-3 rounded-full bg-[linear-gradient(100deg,#f7cf6b,#d9a23a_55%,#ffe9a8)] px-3 py-1 text-[11px] font-extrabold tracking-[0.14em] text-midnight shadow-[0_6px_18px_rgba(245,190,80,.55)] sm:text-[12px]"
          style={delay(350 + index * 160)}
        >
          {copy.includedTag}
        </span>

        <div className="px-2.5 pt-0.5 pb-3 text-center sm:px-4 sm:pt-1 sm:pb-4">
          <p className="text-[14px] leading-[1.2] font-extrabold sm:text-[16px]">
            {gift.name}
          </p>
          <p className="mt-1 flex flex-wrap items-baseline justify-center gap-x-1.5 text-[12px] sm:text-[13px]">
            {gift.size ? <span className="text-steel">{gift.size}</span> : null}
            {gift.listPrice ? (
              <s className="text-steel tabular-nums">{gift.listPrice}</s>
            ) : null}
            <span className="font-extrabold text-cobalt">{copy.included}</span>
          </p>
          {/* Which orders it comes with — the bottles do not share one rule. */}
          <p className="mt-0.5 text-[11px] font-semibold tracking-[0.04em] text-steel sm:text-[12px]">
            {gift.conditionShort}
          </p>
        </div>
      </Link>
    </li>
  );
}

export function HeroSale({ gifts }: { gifts: SaleGift[] }) {
  const sized = (g: SaleGift) => [g.name, g.size].filter(Boolean).join(" ");
  // Every-order bottles first, then the ones that need a minimum order.
  const ordered = [...gifts].sort(
    (a, b) => Number(a.condition !== "with every order") - Number(b.condition !== "with every order")
  );
  const lead = ordered.map((g) => copy.bodyOne(sized(g), g.condition)).join(" ");
  const body = [lead, copy.bodyTail].join(" ");
  const perks = [...copy.perks, brandConfig.promos.shippingSpeed.label];

  return <SaleSection gifts={gifts} body={body} perks={perks} />;
}

function SaleSection({
  gifts,
  body,
  perks,
}: {
  gifts: SaleGift[];
  body: string;
  perks: string[];
}) {
  return (
    <section className="relative isolate overflow-hidden bg-midnight text-white">
      {/* The field: two slow light sources and a faint dot lattice that
          fades out toward the edges. Decorative. */}
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        <div className="sale-glow absolute -top-[30%] right-[-10%] size-[70vmax] rounded-full bg-[radial-gradient(closest-side,rgba(43,111,204,.55),transparent)]" />
        <div className="sale-glow sale-glow-2 absolute -bottom-[45%] left-[-15%] size-[60vmax] rounded-full bg-[radial-gradient(closest-side,rgba(30,58,110,.9),transparent)]" />
        <div className="sale-glow absolute top-[10%] left-[18%] size-[38vmax] rounded-full bg-[radial-gradient(closest-side,rgba(108,76,255,.3),transparent)]" />
        <div className="sale-stars absolute inset-0" />
        <div className="sale-stars sale-stars-2 absolute inset-0" />
      </div>

      <div
        className={cn(
          CONTAINER,
          // Below lg: one centred column — chip, headline, body, the bottles,
          // then a full-width CTA and the stats (owner request 2026-12-01).
          // From lg: copy and CTA stacked on the left, bottles on the right.
          "grid gap-x-10 gap-y-5 pt-6 pb-8 text-center sm:gap-y-7 md:py-12 lg:min-h-[660px] lg:grid-cols-[minmax(0,1fr)_auto] lg:grid-rows-[auto_auto] lg:content-center lg:gap-y-0 lg:py-16 lg:text-left"
        )}
      >
        <div className="mx-auto max-w-[600px] lg:mx-0 lg:self-end">
          <ul
            className="sale-rise flex flex-wrap justify-center gap-2 lg:justify-start"
            style={delay(0)}
          >
            {copy.chips.map((chip, i) => (
              <li
                key={chip}
                className={cn(
                  "rounded-full px-3 py-1 text-[11px] font-extrabold tracking-[0.14em] uppercase sm:px-3.5 sm:py-1.5 sm:text-[12px]",
                  i === 0
                    ? "neon-chip inline-flex items-center gap-2"
                    : "hidden border border-white/25 text-haze-pale sm:block"
                )}
              >
                {i === 0 ? (
                  <span
                    aria-hidden="true"
                    className="size-1.5 rounded-full bg-[#f7cf6b] shadow-[0_0_8px_#f7cf6b]"
                  />
                ) : null}
                {chip}
              </li>
            ))}
          </ul>

          {/* Neon headline (globals.css, "Neon type"): heavy uppercase sans,
              the products in gradient and white, INCLUDED in glowing gold at
              poster size. One h1, read in order by a screen reader. */}
          <h1
            className="sale-rise mt-4 mb-3 font-manrope leading-[0.98] font-extrabold tracking-[-0.025em] text-white uppercase sm:mt-6 sm:mb-5"
            style={delay(90)}
          >
            <span className="block text-[clamp(27px,5.1vw,58px)]">
              <span className="neon-blue">{copy.headingLead}</span>{" "}
              <span className="neon-white whitespace-nowrap">
                {copy.headingJoin}
              </span>
            </span>
            <span className="neon-gold -ml-[0.04em] inline-block pr-[0.06em] text-[clamp(50px,10.4vw,112px)] leading-[0.98]">
              {copy.headingIncluded}
            </span>
            <span className="mt-1 block text-[clamp(15px,2.1vw,24px)] tracking-[0.16em] text-haze-pale">
              {copy.emphasis}
            </span>
          </h1>

          <p
            className="sale-rise mx-auto max-w-[330px] text-[14px] leading-[1.5] text-pretty text-haze-light sm:max-w-none sm:text-[17px] sm:leading-[1.6] lg:mb-7"
            style={delay(180)}
          >
            {/* The word "included" is lit wherever the sentence says it. */}
            {body.split(/\b(included)\b/i).map((part, i) =>
              /^included$/i.test(part) ? (
                <strong key={i} className="neon-gold-text font-extrabold uppercase">
                  {part}
                </strong>
              ) : (
                part
              )
            )}
          </p>

        </div>

        <ul className="flex items-start justify-center gap-3.5 pb-3 sm:gap-6 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:justify-end lg:self-center lg:pb-0">
          {gifts.map((gift, i) => (
            <Bottle key={gift.product.productId} gift={gift} index={i} />
          ))}
        </ul>

        <div className="mx-auto w-full max-w-[600px] lg:col-start-1 lg:row-start-2 lg:mx-0 lg:self-start">
          <div
            className="sale-rise flex flex-wrap items-center justify-center gap-3 lg:justify-start"
            style={delay(270)}
          >
            <Link
              href="/catalog"
              className="neon-cta inline-flex h-[54px] w-full items-center justify-center gap-3 rounded-full px-9 text-[17px] font-extrabold text-white hover:text-white sm:h-[58px] sm:w-auto sm:px-12 sm:text-[18px]"
            >
              {copy.cta} <Arrow />
            </Link>
            <Link
              href="#coa"
              className="hidden h-[58px] items-center rounded-full border border-white/30 px-6 sm:inline-flex text-[15px] font-bold text-white transition-colors hover:border-white/60 hover:bg-white/8 hover:text-white sm:text-[16px]"
            >
              {heroCopy.trustCta}
            </Link>
          </div>

          {/* Phones: the four stats as a 2 × 2 grid. From md the perks row
              takes over. */}
          <dl
            className="sale-rise mt-6 grid grid-cols-2 gap-x-3 gap-y-4 border-t border-white/14 pt-5 md:hidden"
            style={delay(360)}
          >
            {redesignHome.hero.stats.map((stat) => (
              <div key={stat.label} className="flex flex-col-reverse">
                <dt className="text-[12px] leading-[1.3] text-haze">
                  {stat.label}
                </dt>
                <dd className="text-[20px] font-extrabold text-white">
                  {stat.value}
                </dd>
              </div>
            ))}
          </dl>

          <ul
            className="sale-rise mt-7 hidden flex-wrap justify-center gap-x-6 gap-y-2 border-t border-white/14 pt-5 text-[13px] font-semibold text-haze-light md:flex lg:justify-start"
            style={delay(360)}
          >
            {perks.map((perk) => (
              <li key={perk} className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="size-1.5 rounded-full bg-azure"
                />
                {perk}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

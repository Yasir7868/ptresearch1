/**
 * CertificateRail — "the paperwork": the published purity certificates as a
 * row of documents a researcher can open before ordering. Each card is page 1
 * of the real PDF, the measured purity, the product and its batch label; the
 * whole card opens the certificate.
 *
 * Above the row, three figures counted from the same records: how many
 * certificates are published, and the lowest and highest measured purity.
 * The lowest is stated on purpose — it is the number a skeptic looks for.
 *
 * REAL data only (certificates.ts). Fewer than two certificates → the section
 * does not render. The row is a native scroll-snap rail: it swipes on phones,
 * scrolls with a trackpad or keyboard on desktop, and needs no script.
 * Server component.
 */

import Image from "next/image";
import Link from "next/link";
import type { Product } from "@/lib/woo/types";
import { redesignHome } from "@/content/site-copy";
import { publishedCertificates } from "./certificates";
import { Arrow, CONTAINER, Kicker, SERIF } from "./parts";
import { cn } from "@/lib/utils";

const copy = redesignHome.certificates;

/** Cards shown in the rail; the button under it opens the full library. */
const RAIL_COUNT = 8;

export function CertificateRail({ products }: { products: Product[] }) {
  const all = publishedCertificates(products);
  if (all.length < 2) return null;

  const values = all.map((c) => c.value);
  const figures = [
    { value: String(all.length), label: copy.figures.count },
    { value: `${Math.min(...values).toFixed(2)}%`, label: copy.figures.lowest },
    { value: `${Math.max(...values).toFixed(2)}%`, label: copy.figures.highest },
  ];
  // The rail is the documents themselves, so it shows only certificates with
  // a page image; the rest are counted above and listed in the library.
  const rail = all.filter((c) => c.thumb).slice(0, RAIL_COUNT);
  if (rail.length < 2) return null;

  return (
    <section className="py-10 md:py-16">
      <div
        className={cn(
          CONTAINER,
          "mb-7 grid grid-cols-[repeat(auto-fit,minmax(min(300px,100%),1fr))] items-end gap-x-10 gap-y-6"
        )}
      >
        <div>
          <Kicker>{copy.eyebrow}</Kicker>
          <h2
            className={cn(
              SERIF,
              "mt-2 mb-3 text-[clamp(28px,3.8vw,42px)] tracking-[-0.015em] text-pretty text-navy-ink"
            )}
          >
            {copy.heading}
          </h2>
          <p className="max-w-[520px] text-[16px] leading-[1.65] text-steel-ink">
            {copy.body}
          </p>
        </div>

        <dl className="grid grid-cols-3 gap-3">
          {figures.map((figure) => (
            <div
              key={figure.label}
              className="flex flex-col-reverse justify-end rounded-[12px] border border-rule bg-white p-3.5 sm:p-4"
            >
              <dt className="mt-1 text-[12px] leading-[1.35] text-steel sm:text-[13px]">
                {figure.label}
              </dt>
              <dd className="text-[22px] font-extrabold text-navy-ink tabular-nums sm:text-[28px]">
                {figure.value}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      {/* The rail bleeds to the viewport edge on the right so a cut-off card
          signals there is more; its left padding tracks the page container. */}
      <ul
        aria-label={copy.railLabel}
        className="flex snap-x snap-mandatory scroll-px-6 gap-3 overflow-x-auto px-6 pb-4 sm:gap-4 min-[1240px]:scroll-px-[calc((100vw-1240px)/2+24px)] min-[1240px]:px-[calc((100vw-1240px)/2+24px)]"
      >
        {rail.map((cert) => (
          <li
            key={cert.product.productId}
            // `relative`: the card holds an sr-only span (position: absolute). With
            // no positioned ancestor inside the scroller it was placed against
            // the page, ~1,800px out, and made the whole page wider than a phone.
            className="relative w-[220px] shrink-0 snap-start sm:w-[250px]"
          >
            <a
              href={cert.coaUrl}
              target="_blank"
              rel="noopener"
              className="group flex h-full flex-col overflow-hidden rounded-xl border border-rule bg-white text-navy-ink transition-[border-color,box-shadow] duration-200 hover:border-cobalt hover:text-navy-ink hover:shadow-[0_10px_30px_rgba(11,27,51,.08)]"
            >
              <div className="relative aspect-[5/4] overflow-hidden border-b border-rule bg-frost">
                {cert.thumb ? (
                  <Image
                    src={cert.thumb}
                    alt=""
                    width={640}
                    height={905}
                    sizes="250px"
                    className="w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                  />
                ) : null}
              </div>
              <div className="flex flex-1 flex-col p-4">
                <p className="text-[11px] font-bold tracking-[0.1em] text-steel uppercase">
                  {copy.purityLabel}
                </p>
                <p className="text-[30px] leading-[1.1] font-extrabold text-cobalt tabular-nums">
                  {cert.purity}
                </p>
                <p className="mt-2 text-[15px] leading-[1.3] font-extrabold text-pretty">
                  {cert.name}
                </p>
                <p className="mt-0.5 text-[13px] text-steel tabular-nums">
                  {copy.lotPrefix} {cert.lot}
                </p>
                <p className="mt-auto pt-3 text-[13px] font-bold text-cobalt">
                  {copy.open} <Arrow />
                  <span className="sr-only"> — {cert.name}</span>
                </p>
              </div>
            </a>
          </li>
        ))}
      </ul>

      <div className={cn(CONTAINER, "mt-3")}>
        <Link
          href="/coa"
          className="inline-flex h-11 items-center gap-2 rounded-lg border border-rule bg-white px-4 text-[14px] font-bold text-navy transition-colors hover:border-cobalt hover:text-navy"
        >
          {copy.viewAll(all.length)} <Arrow />
        </Link>
      </div>
    </section>
  );
}

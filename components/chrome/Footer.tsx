/**
 * Footer — light ice-blue band (2026-09 CRO redesign, DESIGN.md §0): logo +
 * the brand line, "Useful Links", "Policies", and the research-use line, then
 * the FDA disclaimer in full (processor requirement, 2026-12), over a bottom
 * rule with the copyright and the accepted card logos. Server component;
 * FooterColumn is its one client leaf (the link columns fold on phones, where
 * the whole footer is centred — owner request 2026-12-01).
 *
 * Copy: live strings (footerCopy, brandConfig.hero.subhead, compliance,
 * termsPage) plus the design's labels (redesignChrome.footer). The design
 * listed Mastercard; the live checkout does not accept it.
 */

import Link from "next/link";
import Image from "next/image";
import { brandConfig } from "@/content/brand-config";
import { compliance } from "@/content/compliance";
import { bulkCopy } from "@/content/bulk";
import {
  footerCopy,
  privacyPage,
  redesignChrome,
  termsPage,
} from "@/content/site-copy";
import { FooterColumn } from "./FooterColumn";
import { CardLogos } from "./CardLogos";

const { links } = footerCopy;
const labels = redesignChrome.footer;

/** Same slug rule as LegalDocument's section anchors. */
function anchorId(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const refundsSection = termsPage.sections.find((s) => /refund/i.test(s.heading));

const USEFUL_LINKS = [
  { label: links.home, href: "/" },
  { label: links.catalog, href: "/catalog" },
  { label: bulkCopy.navLabel, href: "/bulk" },
  { label: links.coa, href: "/coa" },
  { label: links.faq, href: "/faq" },
  { label: links.contact, href: "/contact" },
] as const;

const POLICY_LINKS = [
  { label: labels.shipping, href: "/shipping" },
  {
    label: labels.refunds,
    href: refundsSection ? `/terms#${anchorId(refundsSection.heading)}` : "/terms",
  },
  { label: privacyPage.title, href: "/privacy" },
  { label: termsPage.title, href: "/terms" },
] as const;

const linkClass = "text-cobalt transition-colors hover:text-navy-ink";

export function Footer() {
  return (
    <footer className="border-t border-ice-rule bg-ice font-manrope leading-[normal] text-navy-ink">
      <div className="mx-auto grid max-w-[1240px] px-6 pt-9 pb-6 text-center md:grid-cols-[repeat(auto-fit,minmax(220px,1fr))] md:gap-8 md:pt-12 md:text-left">
        <div className="pb-6 md:pb-0">
          <Image
            src="/brand/logo-wordmark.png"
            alt={brandConfig.name}
            width={344}
            height={120}
            className="mx-auto mb-3.5 h-12 w-auto md:mx-0"
          />
          <p className="mx-auto max-w-[420px] text-[14px] leading-[1.6] text-steel-ink md:mx-0 md:max-w-none">
            {brandConfig.hero.subhead}
          </p>
        </div>

        <FooterColumn heading={footerCopy.linksHeading}>
          <ul className="grid gap-3 text-[14px] md:gap-2">
            {USEFUL_LINKS.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className={linkClass}>
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </FooterColumn>

        <FooterColumn heading={labels.policiesHeading}>
          <ul className="grid gap-3 text-[14px] md:gap-2">
            {POLICY_LINKS.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className={linkClass}>
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </FooterColumn>

      </div>

      {/* FDA disclaimer — full text on every page, with the research-use and
          intended-use line. Plain text in the DOM, never an image. */}
      <div className="mx-auto max-w-[1240px] border-t border-ice-rule px-6 py-5 text-center md:text-left">
        <p className="text-[12px] font-extrabold tracking-[0.08em] text-navy-ink uppercase">
          {compliance.fdaHeading}
        </p>
        <p className="mt-2 text-[12.5px] leading-[1.65] text-steel-ink">
          {compliance.fdaDisclaimer}
        </p>
        <p className="mt-2 text-[12.5px] leading-[1.65] font-semibold text-steel-ink">
          {compliance.footerNote}
        </p>
      </div>

      <div className="mx-auto flex max-w-[1240px] flex-col items-center gap-3 border-t border-ice-rule px-6 pt-4 pb-7 text-center text-[12px] text-steel md:flex-row md:flex-wrap md:justify-between md:text-left">
        <span>
          © {new Date().getFullYear()} {brandConfig.name}™
        </span>
        <span className="flex flex-col items-center gap-2 sm:flex-row sm:gap-3">
          <span>{labels.payments}</span>
          <CardLogos label={labels.cardsLabel} />
        </span>
      </div>
    </footer>
  );
}

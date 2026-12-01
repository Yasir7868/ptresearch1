/**
 * Compliance lines — research-use-only (RUO) framing for Primetime Research.
 * RUO framing is a first-class trust element of this site, not fine print.
 *
 * The RUO lines are the store's own published copy. The FDA disclaimer and the
 * research-use confirmation were added 2026-12 at the payment processor's
 * request; their wording is the processor's and must not be paraphrased.
 */

import { brandConfig } from "./brand-config";

/**
 * The name the FDA disclaimer is issued under. The processor asks for the
 * legal / DBA name: change it here if that differs from the brand name, and
 * the footer and the Terms follow.
 */
export const MERCHANT_NAME: string = brandConfig.name;

export const compliance = {
  /** Top strip of the live homepage. */
  ruoStrip: "FOR RESEARCH USE ONLY",

  /** Footer, every page: research use and intended use. */
  footerNote:
    "All products are sold for research, laboratory, or analytical purposes only, and are not for human or animal consumption.",

  /** Closing line of the live age-gate popup. */
  ageGateDisclaimer:
    "All products available on Primetime Research are strictly intended for laboratory research use only. " +
    "They are not for human consumption, medical treatment, or veterinary use.",

  /** Last paragraph of the WooCommerce short description on live products. */
  productRuoLine:
    "For research use only. Not for human or veterinary consumption. " +
    "Not intended for diagnosis, treatment, cure, or prevention of any disease.",

  /** Heading over the FDA disclaimer in the footer and the Terms. */
  fdaHeading: "FDA Disclaimer",

  /**
   * The FDA disclaimer, verbatim from the processor's requirements. Shown in
   * the footer of every page and as its own section of the Terms.
   */
  fdaDisclaimer:
    `${MERCHANT_NAME} is a chemical supplier. ` +
    `${MERCHANT_NAME} is not a compounding pharmacy or chemical compounding facility as defined under 503A of the Federal Food, Drug, and Cosmetic Act. ` +
    `${MERCHANT_NAME} is not an outsourcing facility as defined under 503B of the Federal Food, Drug, and Cosmetic Act. ` +
    "The statements made regarding these products have not been evaluated by the Food and Drug Administration. " +
    "The efficacy of these products has not been confirmed by FDA-approved research. " +
    "These products are not intended to diagnose, treat, cure, or prevent any disease.",

  /**
   * The required Research Use Confirmation checkbox (registration and
   * checkout). All three statements are required by the processor: research
   * use only, not for human or animal consumption, qualified researcher 18+.
   */
  researchUseConfirmation:
    "I confirm that all products are for laboratory research use only, are not for human or animal consumption, " +
    "and that I am a qualified researcher 18 years of age or older.",

  /** Shown when the confirmation box is left unchecked. */
  researchUseRequired:
    "Please confirm the research use statement to continue.",
} as const;

export type Compliance = typeof compliance;

# Primetime Research — Product Brief

Production Next.js storefront for **Primetime Research** (research-peptide
e-commerce, live store: `ptresearch.shop`). This repo is the front-end rebuild;
product imagery + canonical copy come from the live WooCommerce store.

## Audience & register

- **Audience:** researchers buying peptides and peptide blends for laboratory
  use. They compare purity numbers, COAs, and prices. They distrust hype.
- **Register:** PRODUCT / clinical — restrained, precise, trust-first. The
  site reads like a beautifully typeset lab document, not a supplement shop.
- **Copy style:** short sentences, concrete details, zero marketing fluff.
  Banned words: unleash, elevate, streamline, leverage, cutting-edge,
  game-changing, revolutionize, empower, delve, foster, spearhead, robust,
  seamless. No emoji anywhere.

## Verbatim client copy (do not rewrite)

All site copy is the LIVE ptresearch.shop copy, re-harvested 2026-09-17 from
every page in the live sitemaps plus the cart and checkout. It lives in
`content/site-copy.ts` (organized by live page and section, with the live
site's own typos and contradictions listed at the top), promo labels and the
tagline in `content/brand-config.ts`, and RUO lines in `content/compliance.ts`.
Components read from those files; do not type copy into components. Pages
that exist only on this site (About, Shipping, Contact) use live copy only.

- Hero headline: **"Premium-Grade Peptides"**
- Hero subhead: **"At Primetime Research, we’re committed to providing
  researchers with the highest quality peptides and peptide blends in the
  industry."**
- Tagline: **"Empowering Ideas Through Research"** (replaced "Where Innovation
  Meets Research Excellence" on the live homepage)

Promos (live offers, display verbatim; constants in `content/brand-config.ts`):

- "LIMITED OFFER" / "USE CODE: PT25" / "25% off all Research Compounds" /
  "Shop Now" — top banner on every page except the homepage
- "2-Day Shipping | Free Shipping $200+" — homepage strip
- The "Buy One Get One 50% Off" banner is hidden on the live site and the live
  cart no longer applies it, so it is gone from copy and cart math.

## Compliance framing (prominent, not fine print)

RUO framing is a first-class trust element. Strings live in
`content/compliance.ts`, verbatim from the live site:

- Homepage strip: **"FOR RESEARCH USE ONLY"**
- Footer: **"All products are sold for research, laboratory, or analytical
  purposes only, and are not for human consumption"**
- Age-gate disclaimer and the product-description RUO line.
- **FDA disclaimer** (`compliance.fdaDisclaimer`): printed in full in the
  footer of every page and as §21 of the Terms. The wording is the payment
  processor's (review of 2026-11-30) — do not paraphrase it. It is issued
  under `MERCHANT_NAME` in `content/compliance.ts`; set that to the legal /
  DBA name if it differs from the brand name.
- **Research Use Confirmation** (`compliance.researchUseConfirmation`): a
  required checkbox at registration and on every checkout. All three parts
  are required: research use only, not for human or animal consumption,
  qualified researcher 18+.

## Processor requirements (review of 2026-11-30) — do not regress

- **An account with a password is required to order.** `/checkout` shows the
  sign-in / create-account panel to a signed-out visitor, and
  `/api/payment/luqra/charge` returns 401 without a customer session.
  Accounts: `lib/customers/`, forms `components/account/`, copy and the
  Business Type list `content/account.ts`. Sign in with Google
  (`lib/customers/oauth.ts`) is an alternative to the password, never a way
  round the rest: a first social sign-in still has to complete
  `/account/complete` (Business Type + Research Use Confirmation + Terms)
  before an account exists.
- **Business Type** is required at registration and on every order; **EIN /
  Tax ID** is offered at checkout and always optional. Both are stored on the
  order with the time the confirmations were accepted.
- **Nothing is added to the cart automatically** (review of 2026-12). The
  cart and the stored order hold exactly what the customer added. The gift
  rules, the cart gift lines and the savings bar were removed; do not bring
  them back.
- **Klow Blend is an order line from checkout on** (owner request
  2026-12-31, against the processor review above — the owner's decision). On
  orders of $150 or more the checkout summary lists it as "Included" and the
  server writes it onto the order as a no-charge line (`orderLine` on the
  gift, `lib/orders/price.ts`), so the receipt, the WooCommerce order and its
  emails, and ShipStation show it. It is still never a cart line.
- **No "FREE" promotional wording.** "Free shipping" is allowed.
- **Sale hero — "included", advertisement only** (owner request 2026-12-10).
  The homepage sale hero and research bar say a Bacteriostatic Water is
  "included with every order" and a Klow Blend "with orders of $150 or more"
  (owner request 2026-12-15; `minimumMinor` on the gift, applied to items
  after discounts and before shipping, `lib/orders/included.ts`)
  (`redesignHome.heroPromo`, `components/landing/HeroSale.tsx`). Fulfilment
  packs the bottles; the site adds nothing to a cart or an order. The
  processor also asked that no items be given as free (review of 2026-12),
  which an "included" offer may still fall under — set `heroPromo.enabled`
  to false to take it down.
- **No gift cards** (review of 2026-12). The page, its nav link and its
  pricing path are gone; the old URLs redirect to `/catalog`. A gift card
  left in a saved cart is dropped on read (`lib/cart.tsx`).
- **One age across the site: 18.** The age gate, Terms §2, Privacy §9 and the
  Research Use Confirmation all say 18 (review of 2026-12: the gate said 21
  while the Terms said 18). Change them together or not at all.
- **No separate "supplies" tab** (review of 2026-12). Bacteriostatic water is
  listed with every other product on `/catalog` and `/bulk`; neither page
  has a supplies filter.
- **"Size", never "Dosage"**, for the size option.
- **Never "compounded" / "compounding"** about this business, except inside
  the FDA disclaimer.
- **Product descriptions** are specific to each product and state the form:
  `content/product-descriptions.ts`. Every lyophilized product says
  "Supplied as a lyophilized powder for laboratory research", with the amount
  read from the catalog. Descriptions use the site's product names.
- **COA names match product names, and each button opens that product's own
  report** (`content/coa-list.ts`). No certificate for a product = no button,
  never another product's file.
- **Card logos** (Visa, American Express, Discover; never Mastercard) in the
  footer and on checkout: `components/chrome/CardLogos.tsx`.
- **No demo pages.** Track Order looks up real orders; the affiliate page is
  gone.

## HARD RULES (violations = rework)

1. **GLP coding discipline.** GLP-compound trade names are NEVER written
   expanded anywhere in this repo — no file, no comment, no fixture, no
   commit message. The product whose live name starts "Sema" is ALWAYS
   displayed and stored as **"GLP1-SM"**. "GLP-2-TZ" → display **"GLP2-TZ"**.
   "GLP3-RT" stays **"GLP3-RT"**. A `DISPLAY_NAME_OVERRIDES` map keyed by
   product id/sku in the catalog mapper enforces this — raw harvested names
   must pass through the mapper before they touch UI, cart, JSON-LD, or
   fixtures.
2. **No real client contacts anywhere.** Any placeholder email in UI copy
   must be the site's own support address string as it appears in the live
   store copy (harvest it — never invent one). Test data uses a
   developer-owned mailbox only, never a customer address.
3. **Attribution.** If company attribution is ever needed client-facing, it
   is "Sentravision" (never with LLC/Inc) — but this site itself carries NO
   Sentravision branding.
4. **Indexability.** `lib/seo.ts` gates robots on `NEXT_PUBLIC_INDEXABLE`.
   Preview/staging deployments must never set it to "true".

## Architecture seams

- **Cart:** `lib/cart.tsx` — `CartAdapter` interface; the shipped
  `LocalStorageCartAdapter` computes totals locally (PT25, free shipping
  ≥ $200). The future WooCommerce adapter (WC Store API) returns
  server-canonical totals with zero component changes. `CartItem`/
  `AddItemInput` already carry `productId`/`variationId`/`variation` for the
  swap. All money = integer minor units (cents).
- **Analytics:** `lib/analytics.ts` — console stub; PostHog swaps in via
  `setAnalyticsAdapter`.
- **Admin panel:** `/admin` (see README "Admin panel"). Reads and writes
  WooCommerce through the REST API (`lib/admin/woo/`), staff accounts in SQLite
  (`lib/admin/db.ts`), roles in `lib/admin/permissions.ts`. GLP rule: every
  product name or note text from WooCommerce reaches admin UI only through
  `getCatalogIndex()` (`code()` / `productName()`), which uses the mapper's
  `createGlpTextCoder`. Storefront chrome lives in `app/(store)` so it never
  wraps admin pages.
- **SEO / structured data:** `lib/seo.ts` + `lib/jsonld.ts` (Product,
  Breadcrumb, Organization). JSON-LD uses mapper DISPLAY names only.
- **Theme:** `content/brand-config.ts` palette → `scripts/gen-theme.mjs` →
  generated token block in `app/globals.css` (prebuild hook). Never hand-edit
  the generated block.

## Design system — D3 "Reference Grade"

Full spec: `DESIGN.md`. Navy-and-white printed reference catalog (2026-07
rebrand to the client's live ptresearch.shop palette — navy + white, small
orange accent); the proof (purity number, certificate) is the most-designed
object on every screen.

> **2026-07 softening pass (owner feedback, Matt):** the surface language is
> now SOFT — crop marks retired, plates are 16px-radius soft specimen cards
> with a layered shadow, buttons/inputs 10px, chips full pills, hairline
> lattices replaced by breathing card grids (DESIGN.md §4). Identity —
> palette, type, trophy numerals, chapter bands, duotone, copy — unchanged.

- **Palette (brand-config.ts → tokens; legacy KEY NAMES kept, values swapped):**
  `paper #F7F8FA` cool near-white ground, `surface #FFFFFF` plates, `ink
  #10151D` / `ink-muted #4E5765` text, `hairline #DCE1E9` rules, `band #1F3353`
  chapter-band bg (darker navy), `green #2C4D82` (BRAND NAVY — buttons, links,
  ALL data emphasis on light) / `green-deep #182438` hover, `mint #C7D4E8`
  mist-blue text on navy bands, `amber #F06D22` (ORANGE signal — large display
  + graphic marks on navy bands ONLY, never text on paper), `ok #1E7A4A`
  in-stock + earned verified mark, `warn-wash #FDEEE2`, `error #B3341C`.
  `accent`/`accent-ink` are ALIASES of green/green-deep (legacy
  `text-accent`/`bg-accent` call sites stay on-palette). Orange failing
  text-contrast on paper is BY DESIGN.
- **Type (2026-07 reset, owner directive Matt: "more normal and clean"):**
  ONE face site-wide — Satoshi Variable (ITF FFL via Fontshare, self-hosted,
  `--font-satoshi`). Fraunces + General Sans are RETIRED (files on disk,
  unwired); every font var (`--font-sans`/`-mono`/`-display`/`-heading` +
  legacy aliases) resolves to Satoshi. No code font, no serif. Body 16px/1.6
  ~430. Numbers: `.trophy-num` (Satoshi 700 poster numeral, purity/hero) vs
  `.data-num`/`.data-mono` (Satoshi 500 `tabular-nums lining-nums`,
  prices/mg/cells). `%` on a trophy numeral = `.trophy-pct` span. Full spec:
  DESIGN.md §3.
- **System component:** `components/plate/SpecimenPlate.tsx` (+ `CropMarks`,
  `VerifiedMark`) — square hairline field, crop-mark corner ticks, duotoned
  image, typeset record. Used for product card, category tile, certificate
  card, hero figure. Server-safe (CSS hover, no "use client").
- **Duotone:** `.duotone` references the `#pt-duotone` SVG filter defined once
  in `app/layout.tsx` (navy→slate→white ramp). SSR-safe, no build pipeline.
- **Utilities:** `.band-green` / `.band-green-fg` (navy chapter-band color
  contract — legacy class name), `.paper-grain` (3.5% SVG-noise print grain),
  `.micro-label` / `.micro-label-dark`, `.batch-id` + `.batch-tick` (orange),
  `.warn-line`, `.ledger-table` (ruled). Radius: square (0) everywhere;
  buttons 4px.
- **Motion:** `components/motion/InkWipe.tsx` — the signature navy-band
  bottom-up ink flood (reduced-motion → crossfade). `FadeIn`/`CountUp` retained
  (do NOT count-up purity numerals — they are static by spec).
- **COA thumbs:** `npm run coa:thumbs` renders page 1 of each real purity PDF
  to `public/coa-thumbs/<coded-key>.webp`; manifest `content/coa-thumbs.json`.
  GLP-coded URLs 404 on the live store (expanded filenames) and are skipped —
  never map back to an expanded name.

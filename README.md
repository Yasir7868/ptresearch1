# Primetime Research storefront

Next.js 16 storefront and admin panel for ptresearch.shop. The storefront
renders the catalog from the existing WooCommerce store's public Store API;
the admin panel at `/admin` manages orders, stock and staff access through the
WooCommerce REST API. WooCommerce stays the system of record for products,
prices, stock and orders.

## Status (September 2026)

Design-complete preview. Live at
https://primetime-redesign-production.up.railway.app (noindexed).

What works today:

- Home, catalog, category pages, one page per live product, COA page (a
  searchable list and PDF panel; purity and endotoxin certificates
  self-hosted under `public/coas/`, rows in `content/coa-list.ts`), FAQ, terms, privacy,
  shipping, contact, account, track-order.
- Catalog, prices, variations and stock read live from
  `https://ptresearch.shop/wp-json/wc/store/v1` at build time and revalidate.
- Age gate (crawler-safe client overlay, cookie-persisted).
- Cart drawer and cart page.

Added for the payment processor's review of 2026-11-30 (see "Customer
accounts and compliance" below): customer accounts, an account-gated
checkout with Business Type, optional EIN / Tax ID and a Research Use
Confirmation, the FDA disclaimer in the footer and Terms, product-specific
descriptions, self-hosted product images, card logos, and a working Track
Order page.

What is a demo, not wired to WooCommerce yet:

- **Cart totals and the WooCommerce order.** `lib/cart.tsx` is an adapter seam.
  The shipped adapter is `LocalStorageCartAdapter`: totals, the `PT25` coupon
  math, the bulk ladder and the free-shipping threshold are computed locally.
  Those local totals now only drive the CART display — **the server re-prices
  every order from the live catalog before charging** (see "Order database").
  **Card payment is real** and **orders are stored**: `/checkout` shows Luqra's
  card fields (see "Payment gateway"), the order is written to SQLite before
  the card is charged, and the sale's own response settles it. What is still
  missing is the WooCommerce order: nothing here creates one, so a paid order
  does not decrement Woo stock or appear in `/admin/orders`.
  The intended production path is a `WooCommerceCartAdapter` over the Store
  API cart endpoints (Cart-Token plus Nonce headers) behind `/api/cart/*`
  proxy routes, with offline Zelle/Venmo gateways as WooCommerce plugins.

Card payment on this Next.js site is live and every order is stored in the
admin database (`/admin/site-orders`), but nothing is written to WooCommerce
yet. Orders placed on the live WordPress site do reach WooCommerce, and those
are what `/admin/orders` and the WooCommerce app show.
- Product images under `public/product-vials/` are generated renders from the
  client's branded sample vial, not photographs.

## Open content questions

`content/site-copy.ts` carries the live WordPress site's copy verbatim
(re-harvested 2026-09-17), with a notes block listing where the live site
contradicts itself (age gate 21 vs terms 18, "2-Day Shipping" vs 2-4 business
days, two contact addresses, the old "PrimeTime Peptides" name and domain in
the legal pages, typos). Products the store lists as not purchasable with no
price (currently 5-Amino-1MQ) are hidden from the
catalog until they are priced. `npm run data:check` reconciles this repo's
category and image maps against the live store; run it after any catalog
change in WooCommerce.

## Running it

```
node >= 22.12
npm install
npm run dev        # http://localhost:3000
npm run build      # runs scripts/gen-theme.mjs first, then next build
npm run lint
npm run typecheck
```

## Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `WP_ORIGIN` | `https://ptresearch.shop` | WooCommerce origin (Store API for the shop, REST API for the admin) |
| `NEXT_PUBLIC_SITE_URL` | `https://<brand-config domain>` | Canonical URL for metadata, sitemap, JSON-LD |
| `NEXT_PUBLIC_INDEXABLE` | unset | Set to `true` only on the production apex. Anything else emits noindex/nofollow. |
| `WOO_CONSUMER_KEY` | unset | Admin: WooCommerce REST API key (Read/Write) |
| `WOO_CONSUMER_SECRET` | unset | Admin: WooCommerce REST API secret |
| `WOO_AUTH_MODE` | `header` | Admin: `query` if the host strips the Authorization header |
| `WOO_WEBHOOK_SECRET` | unset | Admin: secret WooCommerce signs webhooks with |
| `ADMIN_DB_PATH` | `.data/admin.sqlite` in dev | Admin: SQLite file for staff accounts. Required in production, on a persistent volume |
| `ADMIN_SETUP_TOKEN` | unset | Admin: one-time token to create the first owner (16+ characters) |
| `SITE_URL` | `NEXT_PUBLIC_SITE_URL` | Public origin for the Google sign-in redirect URI |
| `LUQRA_SECURITY_KEY` | unset | Luqra: private API key. Server-only; authorizes charges. Unset = checkout shows "Payment is not available" |
| `LUQRA_TOKENIZATION_KEY` | unset | Luqra: public tokenization key for the card fields. Required with the key above |
| `LUQRA_WEBHOOK_SIGNING_KEY` | unset | Luqra: verifies `/api/payment/luqra/webhook`. Unset = that route answers 503 |
| `LUQRA_TEST_MODE` | unset | Luqra: `true` sends every sale as a test (no money moves) |
| `LUQRA_APPLE_PAY` | unset | Luqra: `true` shows the Apple Pay button on checkout (needs domain verification first) |
| `META_PIXEL_ID` | unset | Meta: Pixel / dataset id. Unset = no pixel, nothing sent to Meta. Redeploy after setting |
| `META_CAPI_ACCESS_TOKEN` | unset | Meta: Conversions API token. Server-only. With the id above, turns server events on |
| `META_TEST_EVENT_CODE` | unset | Meta: while set, server events go to Events Manager → Test events and are not counted |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | unset | Accounts: "Continue with Google". Unset = no button |
| `BULK_QUOTE_WEBHOOK_URL` | unset | Bulk: where `/bulk` quote requests are POSTed. Unset = logged server-side only |
| `BULK_QUOTE_WEBHOOK_TOKEN` | unset | Bulk: optional bearer token sent with that POST |

`.env.example` lists them all. The storefront needs no secrets; the admin
secrets are server-only (never `NEXT_PUBLIC_`).

## Payment gateway: Luqra (inline card fields)

**Luqra is the site's only card processor.** Its gateway is a white-labelled
NMI gateway (`luqra.transactiongateway.com`). Without `LUQRA_SECURITY_KEY` and
`LUQRA_TOKENIZATION_KEY` the checkout renders with payment disabled and an
honest notice; it never takes an order it cannot charge.

The processor before Luqra (an embedded Checkout Session SDK, `lib/gateway/`)
was removed on 2026-12-10. Its rows in `payment_events` and `orders` are kept.

`ADMIN_DB_PATH` must be on a persistent volume in production. Orders and
payment events live in that SQLite file; losing it loses the payment record.

### Layout

- **`lib/luqra/config.ts`** — server-only env access. The security key is read
  here and nowhere else.
- **`lib/luqra/client.ts`** — the `sale` call and webhook verification.
- **`lib/orders/checkout-request.ts`** — request schema and "price, then
  create or resume the order".
- **`app/api/payment/luqra/charge`** — prices, writes the order, charges.
- **`app/api/payment/luqra/webhook`** — signed `transaction.sale.success`.
- **`app/api/payment/reconcile`** — payment status for the confirmation page.
- **`components/checkout/LuqraPayment.tsx`** — the card fields and Pay button.
- **`components/checkout/checkout-payload.ts`** — payload types and the cart
  fingerprint the checkout id is derived from.
- **`components/checkout/PaymentStatus.tsx`** — confirmation-page banner.
- **`lib/admin/payments.ts`** + migration 2 — the `payment_events` table.

### Flow

1. Sections 01–04 collect the account, shipping, business details and notes.
   The moment the whole form validates (both confirmations included), the
   card fields mount in section 05 and sections 02–04 lock. "Edit order
   details" unlocks them; re-arming resumes the same order.
2. Card number, expiry and security code are three iframes served by the
   gateway (Collect.js, inline variant). This site's DOM never holds them.
3. **Pay** asks Collect.js for a one-time token and posts it, with the order
   payload and the total on screen, to `/api/payment/luqra/charge`.
4. The server re-prices, creates or resumes the order, and charges the
   **order's** total. If that is not the total the customer was shown, it
   charges nothing and answers 409 with its figure; the button then reads the
   new amount.
5. Approved → the order is `processing` / `paid` in the same request and the
   browser goes to `/order-received`. Declined → the order stays `pending` /
   `unpaid` and another card can be tried against it.

The transaction is stored on the order as `checkout_session_id =
luqra_<transactionid>` and in `payment_events` under the same id.

### Failure cases worth knowing

- **No answer from the gateway** (timeout, network): the charge may have gone
  through. The customer is told not to pay again, the Pay button is disabled,
  and the server logs `UNKNOWN OUTCOME` with the order number. Check the Luqra
  panel. If the webhook is set up it settles the order when the sale did succeed.
- **Approved but the database write failed**: the customer still sees success,
  the log says `PAID but could not record it`, and the webhook repairs it.
- **Double submit**: a second charge for an order with one in flight is
  refused (in-process guard), and a paid order refuses to be charged again.

### Setup

1. Luqra merchant panel → Settings → Security Keys: create a **private** key
   with API permission (`LUQRA_SECURITY_KEY`) and a **public** key with
   Tokenization permission (`LUQRA_TOKENIZATION_KEY`).
2. Settings → Webhooks → Add Endpoint: `${SITE_URL}/api/payment/luqra/webhook`,
   event `transaction.sale.success`. Copy the signing key shown there into
   `LUQRA_WEBHOOK_SIGNING_KEY`.
3. Test with `LUQRA_TEST_MODE=true` (or the account in test mode) and the
   gateway's published test cards before taking a live payment.

### Apple Pay

Off by default. Collect.js draws the button above the card fields, only on a
device and browser that can use Apple Pay, and returns the same kind of
one-time token as the card fields — so the charge route, the pricing check and
the order flow are unchanged. The button sits inside the card step, so the
shipping details, Research Use Confirmation and terms are still required first.

To turn it on:

1. Luqra merchant panel → Settings → Apple Pay: download the **Domain
   Verification File** and put it, with its exact file name, in
   `public/.well-known/`. Deploy, and check it opens at
   `https://<domain>/.well-known/<file name>`.
2. On the same page, add the site's domain (and `www.` if used) to **Allowed
   Domains**.
3. Set `LUQRA_APPLE_PAY=true` and redeploy.

Apple Pay needs a verified `https` domain, so it cannot be tested on
localhost. It also depends on the merchant account's processor supporting it;
if the button never appears on an iPhone, ask Luqra. **Not yet verified
against a live account.**

### Not built

- **Refunds and voids** are done in the Luqra panel; nothing here calls them.
- **3-D Secure, Google Pay** — the gateway supports them through
  Collect.js / Gateway.js; this integration does not use them.

## Meta Pixel + Conversions API

Off until `META_PIXEL_ID` is set. Storefront pages only — the admin panel is
never tracked.

| Meta event | When | Browser pixel | Server (CAPI) |
|---|---|---|---|
| `PageView` | every page and route change | yes | no |
| `ViewContent` | product page opened | yes | yes, via `/api/meta/event` |
| `AddToCart` | item added | yes | yes, via `/api/meta/event` |
| `InitiateCheckout` | cart → checkout | yes | yes, via `/api/meta/event` |
| `AddPaymentInfo` | checkout reaches the card step | yes | yes, via `/api/meta/event` |
| `Purchase` | card approved | yes | yes, from the charge route (and the Luqra webhook if it settles the order) |

- `components/analytics/MetaPixel.tsx` loads the pixel (in `StoreShell`).
- `lib/meta/browser.ts` maps the site's own `track()` events
  (`lib/analytics.ts`) to Meta's and sends each one through the pixel and to
  `/api/meta/event` with one shared `event_id`, so Meta counts it once.
- `lib/meta/capi.ts` sends server events. `Purchase` uses the id
  `purchase-<order number>` on both sides and is sent from the stored paid
  order, so its value is what was actually charged.
- Sent about a person: email, phone, name, city, state, zip (SHA-256 hashed),
  IP, user agent, Meta's `_fbp`/`_fbc` cookies. Sent about products: SKU,
  quantity, price. Product names are never sent, and the pixel's
  `autoConfig` (which reads page metadata on its own) is off.
- To test: set `META_TEST_EVENT_CODE`, open Events Manager → Test events,
  browse the site and place an order with `LUQRA_TEST_MODE=true`. Remove the
  code afterwards or nothing is counted.

## TikTok Pixel + Events API

Off until `TIKTOK_PIXEL_ID` is set; server events also need
`TIKTOK_ACCESS_TOKEN`. Storefront pages only. Same shape as the Meta
integration above.

| TikTok event | When | Browser pixel | Server (Events API) |
|---|---|---|---|
| `Pageview` | every page and route change | yes (TikTok's script watches route changes itself) | no |
| `ViewContent` | product page opened | yes | yes, via `/api/tiktok/event` |
| `AddToCart` | item added | yes | yes, via `/api/tiktok/event` |
| `InitiateCheckout` | cart → checkout | yes | yes, via `/api/tiktok/event` |
| `AddPaymentInfo` | checkout reaches the card step | yes | yes, via `/api/tiktok/event` |
| `Purchase` | card approved | yes | yes, from the charge route (and the Luqra webhook if it settles the order) |

- `components/analytics/TikTokPixel.tsx` loads the pixel;
  `lib/tiktok/browser.ts` maps `track()` events;
  `lib/tiktok/events-api.ts` sends server events. Both halves share one
  `event_id` (`purchase-<order number>` for a purchase), so TikTok counts
  each event once.
- Sent about a person: email, phone, name, zip, customer id (SHA-256 hashed),
  IP, user agent, TikTok's `_ttp` / `ttclid` ids. Sent about products: SKU,
  quantity, price. Product names are never sent by our code, and the pixel's
  page-metadata reading (`autoConfig`) is off. Automatic advanced matching is
  an account setting in TikTok Events Manager, not in this code.
- To test: set `TIKTOK_TEST_EVENT_CODE`, open Events Manager → Test events,
  browse the site and place an order with `LUQRA_TEST_MODE=true`. Remove the
  code afterwards.

## Order database

Every order taken on this storefront is written to the admin SQLite database
(`ADMIN_DB_PATH`) **before** the customer is charged, so a payment can never
exist without an order to attach it to.

- **`lib/orders/price.ts`** — re-prices a submitted cart from the live catalog.
- **`lib/orders/store.ts`** — create / read / settle orders.
- **`lib/totals.ts`** — the pricing arithmetic, shared with the browser cart.
- **Migration 3** (`lib/admin/db.ts`) — the `orders` and `order_items` tables.
- **`/admin/site-orders`** — the staff list. Separate from `/admin/orders`,
  which reads WooCommerce.
- **`/order-received?order=<orderKey>`** — the customer's copy, rendered from
  the order row rather than from browser storage, so it survives a reload, a
  different device, or being opened next week.

### The browser does not set prices

This is the rule the whole design hangs on. The checkout sends buyer details
and **product references only** — ids and quantities. The server looks each one
up in the live catalog, prices it, recomputes the totals with the same
arithmetic the cart used, and stores that. A customer editing the request
changes what they receive, never what they pay.

The stored order holds exactly the lines the customer submitted. Nothing is
added to an order automatically and nothing is given at no charge (processor
review 2026-12). Gift cards are not sold.

Two consequences worth knowing:

- If the catalog price changed while someone was checking out, the server total
  differs from the cart's. The customer is **shown the server figure before
  paying** (`checkoutPayment.repriced`), because that is the number being
  charged.
- A line whose product can no longer be priced rejects the whole order with a
  409 and a customer-safe message, rather than quietly dropping it.

### Order lifecycle

| Stage | `status` | `payment_status` |
|---|---|---|
| Created, before payment | `pending` | `unpaid` |
| Approved sale (or its signed webhook) | `processing` | `paid` |
| Declined or errored sale | `pending` | `unpaid` (another card can be tried) |

`failed` / `cancelled` / `expired` only appear on orders from the previous
processor.

`order_key` is an unguessable random token and the idempotency handle
end-to-end: it is the confirmation page's URL
parameter, and what a retry resubmits to resume an order instead of creating a
second one. A paid order refuses to be charged again (409).

### Verified end-to-end

Locally on 2026-12-10, against the live catalog and Luqra's real gateway with
a deliberately invalid security key (so no sale could be approved):

- One-line order priced server-side to $64.00.
- Client claiming `expected_total_minor: 1` — 409 `repriced`, nothing charged.
- Resubmitting the same `order_key` — no duplicate order (still `PT-1001`).
- Gateway answered "Authentication Failed" — 502, customer-safe message,
  order left `pending` / `unpaid`.
- Webhook with a bad signature — 401. Signed, wrong amount — order unchanged.
  Signed, right amount → `processing` / `paid`, confirmation page shows
  "Payment confirmed".
- Re-charging a paid order — 409.

**Not yet verified:** the card fields rendering and an approved sale. Both
need real Luqra keys.

### Paid orders are copied into WooCommerce

`lib/orders/woo-sync.ts` writes every paid order into WooCommerce as
**Processing**, after the customer has their answer (`after()` in the charge
route and the Luqra webhook), and stores the WooCommerce id in
`orders.woo_order_id`. That is what puts the order in `/admin/orders`, the
WooCommerce mobile app and its analytics, reduces stock, and makes it visible
to anything that connects to WooCommerce (ShipStation, for example).

- The order is sent exactly as charged: this site's line prices, discount and
  shipping as fixed amounts. WooCommerce is not asked to re-price (no
  `coupon_lines`, so coupon usage counts in WooCommerce do not move).
- Never twice: each WooCommerce order carries `_pt_order_key`; before
  creating, recent orders for the same email are checked for it.
- A failure is logged and retried with the next order (last 24 hours only).
- `/admin/site-orders` shows a WooCommerce column and, when paid orders are
  waiting, a button that sends them 15 at a time. Older orders are only sent
  by that button, because WooCommerce may email the customer on creation.
- Needs `WOO_CONSUMER_KEY` / `WOO_CONSUMER_SECRET` with Read/Write.

**Not yet verified against the live WooCommerce store.**

### Still missing

- **No email is sent** — not the receipt, not the staff notification.
- **Stock is not reserved** between order creation and payment, so two people
  can pay for the last vial. Woo order creation is where that gets resolved.

## Customer accounts and compliance

Built for the payment processor's review of 2026-11-30. PRODUCT.md lists the
rules that must not regress; this is how they are implemented.

### An account is required to order

- **`lib/customers/store.ts`** — register, verify a sign-in, update business
  details. Passwords are scrypt (the staff scheme, `lib/admin/password.ts`);
  five wrong passwords lock an account for 15 minutes.
- **`lib/customers/session.ts`** — sessions in an httpOnly cookie
  (`__Host-pt_customer` in production), only the token's hash stored.
- **Migration 4** (`lib/admin/db.ts`) — `customers`, `customer_sessions`,
  and the compliance columns on `orders`. Customers are a separate table
  from staff `users`, with a separate cookie: a customer session is
  meaningless to `/admin`.
- **`app/(store)/account`** — `/account`: sign in / create account, then
  details, business type, EIN / Tax ID and order history.
- **`components/account/AuthPanel.tsx`** — the sign-in / create-account
  panel. Registration requires a Business Type, the Research Use Confirmation
  checkbox and the Terms checkbox; the Server Action re-validates all three.
- **`/checkout`** renders that panel for a signed-out visitor
  (`CheckoutGate`) and the form only for a signed-in one. The gate is also
  enforced where it matters: `/api/payment/luqra/charge` answers 401
  without a customer session, uses the ACCOUNT's email for the order, and
  refuses an order unless `researchUseConfirmed` and `termsAccepted` are
  literally `true` and a valid Business Type is present.
- Every order stores `customer_id`, `business_type`, `tax_id` (optional),
  `research_use_confirmed_at` and `terms_accepted_at`. Staff see them on
  `/admin/site-orders`.

### Sign in with Google

Optional, alongside email and password. The button appears only when
`GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set (see `.env.example`),
so a deployment without them shows email and password only. Google is the
only social provider.

- **`lib/customers/oauth.ts`** — the OpenID Connect code flow, on node:crypto
  and fetch (no auth library): state + nonce + PKCE, the code
  exchange, and ID-token verification — RS256 signature against the
  provider's published keys, issuer, audience, expiry and nonce.
- **`app/api/auth/[provider]/start`** and **`/callback`** — the two legs
  (`provider` is always `google`; anything else is a 404).
- **Migration 5** — `customer_identities` (provider + the provider's stable
  subject id → customer) and `customer_pending_signups`.
- **A first social sign-in does not create an account.** The verified profile
  is parked and the person is sent to `/account/complete` for the Business
  Type, the Research Use Confirmation and the Terms — the same things a
  password registration requires. The email comes from the provider, never
  from that form.
- **Linking.** A social sign-in whose email matches an existing account is
  linked to it only when the provider vouches for the email
  (`email_verified`); otherwise it is refused, so an unverified address can
  never be used to take over an account. An account created by social sign-in
  has no password and cannot be opened with one.

Setup — register this redirect URI exactly
(`SITE_URL` is the public origin, e.g. `https://ptresearch.shop`):

| Provider | Redirect URI | Where |
|---|---|---|
| Google | `<SITE_URL>/api/auth/google/callback` | Google Cloud Console → APIs & Services → Credentials → OAuth client ID (Web application). Also set the OAuth consent screen (app name, support email, the `email` and `profile` scopes) and publish it. |

Then set `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` on the host.

The flow is verified end to end against a stand-in provider (including forged
state, a rogue signing key, `alg: none`, wrong audience / issuer / nonce and
an expired token, all refused). **It has not been run against the real Google
service** — the registered redirect URI is the live site's, so do one real
sign-in there after setting the two values.

Customer accounts live in the same SQLite file as orders (`ADMIN_DB_PATH`),
so the volume requirement is unchanged — but losing the file now also loses
customer accounts. **Back it up.**

**Not built: self-service password reset.** There is no email service in this
stack, so the sign-in form sends people to Contact. `setCustomerPassword()`
in `lib/customers/store.ts` is the staff-side reset; wire it to an admin page
or add an email provider before launch volume makes this a support burden.

### Content that lives in this repo, not in WooCommerce

- **Product descriptions** — `content/product-descriptions.ts`, keyed by
  product id, applied by `lib/woo/local-content.ts`. The store's short
  descriptions are one template sentence on every product; these replace it.
  The amount in each description is read from the catalog's sizes.
  **A new product needs an entry here**, or it shows the store's text.
- **Changing a product photo** — replace it in WooCommerce; the site shows the
  new one within about five minutes (the catalog cache window), served from
  the store. Then run
  `npm run vials:sync` and commit, which copies it onto this site's hosting
  (`content/vial-sources.json` records which store image each copy came
  from). Check the label still reads "Research Use Only" first.
- **Product images** — `public/product-vials/<productId>.webp`, also applied
  by `local-content.ts`. Product pages no longer depend on the WordPress host
  answering image requests. The gallery's second image is the product's own
  purity-certificate thumbnail (`content/coa-thumbs.json`); a product with
  no certificate thumbnail shows the vial only. **A new product needs its
  vial image added**, or it falls back to the store's image URL.
- **FDA disclaimer / research-use wording** — `content/compliance.ts`.

### Track Order

`/track-order` looks an order up in this site's order table by Order ID and
billing email together (`app/(store)/track-order/actions.ts`), rate limited
per IP. It reports order and payment status; there is no carrier tracking
number in the data yet, so it does not show one.

## Bulk ordering (`/bulk` + homepage section)

Volume pricing. One ladder, four surfaces, one source of truth.

- **`content/bulk.ts`** — the tier ladder (`bulkTiers`) and every string. This
  is the only file to edit when pricing changes.
- **`lib/bulk.ts`** — the math (`bulkGroups`, `bulkDiscountMinor`,
  `tierForUnits`). Pure, isomorphic, no I/O.
- **`components/landing/BulkOrder.tsx`** — the homepage section (after the COA
  section, `#bulk`).
- **`app/(store)/bulk/page.tsx`** + **`components/bulk/*`** — the page: tier
  cards, the product grid + order rail, why-bulk, FAQ, quote form (`#quote`).
- **`lib/totals.ts`** — applies the tiers; shared by the cart and the server's
  order pricing so both charge the same number.

### Per product, not per order

Owner directive, 2026-09-25, from the reference bulk page. **The tiers are
earned by one product's unit count, not the order's.**

| Units of ONE product | Discount on that product |
|---|---|
| 10+ | 40% |
| 50+ | 50% |

A **unit** is one vial, whatever its strength. Units are counted **per
compound across its strengths**, so five 10mg plus five 30mg vials of the same
compound are 10 units of it and qualify — the buyer mixes strengths freely.
Each product earns its own tier independently: a 50-unit compound sits on the
top rung while a 10-unit compound on the same order sits on the first, and a
compound below 10 units is simply charged full price without blocking the
others.

This replaced an order-wide ladder, which let someone reach a deep discount
with one vial of ten different compounds — not what volume pricing is for.

**The percentages come from the reference page, not from this store's margins.
Confirm them before launch.** They live in `bulkTiers` and every surface
follows.

Verified against the live catalog through the payment route
(the server prices every order, so these are the numbers that get charged):

| Order | Result |
|---|---|
| 1 unit each of two products | no discount |
| 10 units of one product | 40% off it |
| 5 + 5 of two strengths of one product | **40% off — strengths counted together** |
| 10 of product X + 1 of product Y | 40% off X only |
| 50 units of one product | 50% off it |

### Promo codes do not apply to bulk orders

Owner rule, 2026-09-22. Once an order earns a tier, bulk pricing **is** the
pricing — `PT25` is not applied, whether or not it would have been worth more.

- Entering a code on a cart that already qualifies is **refused**, with a
  reason (`bulkCopy.cart.couponBlocked`), rather than accepted and silently
  ignored.
- A code applied *before* the cart crossed the first rung goes **dormant**: it
  stays in `appliedCoupons`, is listed on `blockedCoupons`, earns nothing, and
  starts counting again if the order drops back under the threshold. The
  totals ledger names it so the zero is never mysterious.

Every rung must stay `>= brandConfig.promos.coupon.percentOff` for as long as
that coupon runs — otherwise, since the two can never combine, the 10th vial
would cost a buyer *more* than the 9th. At 40 / 50 against `PT25`'s 25 there
is plenty of headroom.

### What to do in WooCommerce

The storefront currently computes totals locally (`LocalStorageCartAdapter`).
Once the WooCommerce cart adapter lands, totals become server-canonical — so
WooCommerce has to hold the same ladder or the site will quote a price
checkout does not honour.

**1. Create one coupon per tier** (Marketing → Coupons). Codes must match
`bulkTiers[].code` in `content/bulk.ts`:

| Code | Type | Amount | Minimum quantity **of one product** |
|---|---|---|---|
| `BULK40` | Percentage discount | 40 | 10 |
| `BULK50` | Percentage discount | 50 | 50 |

**The per-product rule is the hard part in WooCommerce.** Core coupons count
the whole cart, so a plain "minimum quantity 10" coupon would fire on ten
different single-vial lines — the exact thing this model exists to prevent,
and it would discount the entire cart rather than the one compound that
earned it. Both behaviours need the plugin route below (Advanced Coupons calls
these *product quantity* conditions plus a *products* restriction), or a
`woocommerce_before_calculate_totals` snippet that groups cart items by
`get_product_id()` — summing variations into their parent — and applies a
per-line discount to each group that reaches the threshold. Mirror
`lib/bulk.ts` `bulkGroups()`; it is the reference implementation.

For each coupon, under **Usage restriction**:

- Tick **Individual use only**. This is what enforces "promo codes do not
  apply to bulk orders" — WooCommerce will refuse `PT25` alongside any of
  these, and drop it if it is already in the cart.
- Leave **Usage limit per user** empty; these are standing offers.
- Set no expiry.

Core WooCommerce coupons have **no minimum-quantity field** — only minimum
spend. Two ways to get the quantity rule:

- **Plugin route (simplest):** *Advanced Coupons* or *WooCommerce Extended
  Coupon Features* add per-product quantity conditions and auto-apply. Turn
  **auto-apply** on for both so the buyer never types a code.
- **Code route (no plugin):** a `woocommerce_before_calculate_totals` snippet
  that groups cart items by parent product id, sums their quantities, and
  discounts each qualifying group's lines. Thresholds are the `minUnits`
  column above.

**2. Cap `PT25` so it cannot reach a bulk order.** *Individual use only* on the
bulk coupons stops the two being applied together, but it does not stop a
buyer who applies `PT25` *first* from keeping it on a 30-unit order that never
auto-applied a bulk coupon. Close that by editing the `PT25` coupon and
setting a **maximum quantity** of one below the first rung (9, with the
default ladder). That field is a plugin feature — the same *Advanced Coupons*
/ *Extended Coupon Features* plugin from step 1 provides it. Without a plugin,
the `woocommerce_before_calculate_totals` snippet must call
`WC()->cart->remove_coupon( 'PT25' )` whenever the item count reaches the
first rung.

**3. Free shipping on any bulk order.** Once any product reaches its minimum
the order ships free regardless of total (`earnsFreeShipping` in
`lib/bulk.ts`), which is more generous than the standing "$200+" rule.
In WooCommerce: Settings → Shipping → your zone → add a **Free shipping**
method with *A minimum order amount OR a coupon*, then tick *Allow free
shipping* on `BULK40` and `BULK50`. Keep the existing $200 free-shipping
method in place alongside it.

**4. Confirm the margins.** The ladder ships at 40 / 50, taken from the
reference bulk page rather than from your margins. Set your real numbers in
`content/bulk.ts` and mirror them in the coupons above. Whatever you choose,
keep the first rung at or above `PT25`'s 25% while that coupon runs.

**5. Point the quote form somewhere.** Set `BULK_QUOTE_WEBHOOK_URL` (and
optionally `BULK_QUOTE_WEBHOOK_TOKEN`) to an endpoint that delivers the
request — a WordPress REST endpoint, an email relay, Zapier/Make/n8n, or a
Slack incoming webhook. The action POSTs JSON:

```json
{
  "type": "bulk_quote_request",
  "receivedAt": "2026-09-22T14:02:11.000Z",
  "name": "...", "email": "...", "organization": "...",
  "orgType": "Commercial Laboratory", "phone": "",
  "compounds": "BPC-157 10mg x 50, TB-500 10mg x 25",
  "cadence": "Quarterly", "notes": "", "consent": true
}
```

With nothing configured the action logs the payload server-side and still
returns success, so a preview deploy never shows a real researcher an error.
**Configure it before launch** or quote requests go nowhere.

**6. Optional — a bulk customer role.** If institutions get standing contract
pricing rather than the public ladder, create a WooCommerce customer role and
use *Wholesale Suite* or role-based pricing rather than coupons, and gate
`/bulk` pricing behind login. Not built here; the current page is public.

## Admin panel (`/admin`)

A staff back office for the WooCommerce store, in the same app.

- **Same orders as WP admin and the WooCommerce app.** Everything is read and
  written through the WooCommerce REST API, so an order or status change made
  in any of the three shows in the other two. Dashboard figures come from
  WooCommerce Analytics, the source the mobile app uses.
- **Dashboard:** orders needing attention (processing, on hold, pending,
  failed), revenue/orders/average order/items for today, 7 or 30 days with the
  previous period for comparison, revenue by day, top products, recent orders,
  stock alerts.
- **Orders:** status tabs with counts (like WP admin), search, date filters,
  bulk status changes, CSV export. Order page: items and totals, status
  changes, private notes and notes to the customer, address edits, refunds
  (manual, or through the gateway when it supports it), resend order details.
- **Products:** stock by product and size, low/out-of-stock views, stock edits.
- **Customers:** everyone who ordered (guests included) with spend and history.
- **Team:** invite people with a role (Owner, Manager, Fulfillment, Viewer;
  the matrix is on the Team page), change roles, disable, remove, create
  password reset links. **Activity** logs every change with who made it.
- **Live updates:** WooCommerce webhooks notify the app of changes; open admin
  tabs check for new orders every 30 seconds and can raise desktop alerts.

### Setting it up

1. **API keys.** WordPress → WooCommerce → Settings → Advanced → REST API →
   Add key. User: an Administrator (or Shop manager). Permissions: Read/Write.
   Set `WOO_CONSUMER_KEY` and `WOO_CONSUMER_SECRET`.
2. **Database.** On Railway, add a volume to the service (for example mounted
   at `/data`) and set `ADMIN_DB_PATH=/data/admin.sqlite`. Without a volume
   every deploy would erase staff accounts, so in production the admin panel
   shows a configuration message until this is set (Railway's
   `RAILWAY_VOLUME_MOUNT_PATH` is picked up automatically when a volume exists).
   On a host with no volumes (Hostinger), set
   `ADMIN_DB_PATH=~/ptresearch-data/admin.sqlite`: `~/` is the server
   account's home directory, writable and outside the deploy folder. The same
   file holds customer accounts and orders — if it cannot be opened, nobody
   can create an account or check out, and `/admin/login` says so.
3. **Secrets.** Set `WOO_WEBHOOK_SECRET` and `ADMIN_SETUP_TOKEN` to long random
   strings (`openssl rand -hex 32`). Deploy.
4. **First owner.** Open `/admin`, enter the setup token, create your account.
   You can remove `ADMIN_SETUP_TOKEN` afterwards.
5. **Webhooks.** Admin → Settings → Test connection, then "Connect webhooks
   automatically". This creates the WooCommerce webhooks pointing at
   `https://<your domain>/api/webhooks/woocommerce`. It must be done from the
   deployed https site, not localhost.
6. **Team.** Admin → Team → Invite someone. The panel shows a one-time link to
   send them (no email is sent automatically).

People who also want the WooCommerce mobile app sign in to the app with a
WordPress account (Shop manager role); panel access is separate from WordPress
logins.

### Security notes

- Sessions are random tokens in an httpOnly cookie (`__Host-` prefixed in
  production), checked against the database on every request, so disabling a
  person signs them out immediately. 30-day maximum, 7 days idle.
- Passwords use scrypt. 5 wrong passwords lock an account for 15 minutes;
  sign-in, setup and link pages are rate limited per IP.
- Every page, Server Action and API route checks the role on the server
  (`lib/admin/auth.ts`); `proxy.ts` only adds a fast redirect and noindex headers.
- Order changes are also written to the WooCommerce order notes with the
  person's name, because all changes share one API key.
- Webhooks are verified with HMAC-SHA256 against `WOO_WEBHOOK_SECRET`.
- Order data is not stored by the panel; a few minutes of counts and figures
  are cached in memory only.
- The SQLite database means a single app instance. Back up the volume.

### Locked out?

From a shell on the server (Railway: `railway ssh`):

```
node scripts/admin-user.mjs list
node scripts/admin-user.mjs reset-link you@example.com --origin https://your-domain
node scripts/admin-user.mjs make-owner you@example.com
node scripts/admin-user.mjs invite-owner you@example.com "Your Name" --origin https://your-domain
```

## Layout

- `app/` routes (App Router). Storefront pages live in the `app/(store)` route
  group (shop chrome in `components/chrome/StoreShell.tsx`); the admin panel is
  `app/admin` (`(auth)` sign-in pages, `(panel)` signed-in pages) with API routes
  in `app/api/admin` and the webhook receiver in `app/api/webhooks/woocommerce`.
  `robots.ts` and `sitemap.ts` honor `NEXT_PUBLIC_INDEXABLE`.
- `lib/admin/` admin panel: auth, sessions, roles (`permissions.ts`), SQLite
  (`db.ts`), activity log, and `woo/` (REST client, orders, analytics,
  products, customers, webhooks).
- `proxy.ts` (Next 16's middleware) guards `/admin` and `/api/admin`.
- `lib/woo/store-api.ts` typed Store API client and product mapper.
- `lib/cart.tsx` cart context and adapter seam.
- `lib/seo.ts`, `lib/jsonld.ts`, `lib/analytics.ts`.
- `content/` brand config, verbatim site copy, category map, COA map, product image map, compliance strings.
- `scripts/gen-theme.mjs` writes CSS tokens from `content/brand-config.ts`; `coa-thumbs.mjs` regenerates COA thumbnails; `data-check.mjs` reconciles the catalog against the live store.
- `DESIGN.md`, `PRODUCT.md`, `AGENTS.md` design and product notes kept from the build, including Next.js 16 gotchas.

## Deploying

Railway: Nixpacks or Node builder, build `npm run build`, start `npm run start`.
Set the variables above per environment. Keep `NEXT_PUBLIC_INDEXABLE` unset on
any preview host. The admin panel needs a volume for `ADMIN_DB_PATH` and runs
as a single instance.

## Production cutover notes

1. Build the WooCommerce cart adapter (above) before pointing the apex here.
2. Exclude `/wp-json/wc/store/*` from every cache layer in front of WordPress
   (LiteSpeed, Jetpack Boost, Cloudflare) or carts cross-contaminate.
3. Pin the WooCommerce and plugin versions; the Store API checkout fields are
   still marked experimental upstream.
4. Move WordPress to a `wp.` subdomain and point the apex at this app.

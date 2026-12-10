/**
 * components/checkout/checkout-payload.ts — what the checkout sends to the
 * payment route, and the cart's stable identity. Isomorphic, no secrets.
 *
 * THE BROWSER DOES NOT SET PRICES. The payload is buyer details and product
 * REFERENCES — ids and quantities. The server re-prices every line from the
 * live catalog (lib/orders/checkout-request.ts).
 */

import type { CartItem, CartTotals } from "@/lib/cart";

/** What the browser is allowed to say about a line: what it is, how many. */
export interface SubmittedLinePayload {
  productId: number;
  variationId?: number | undefined;
  qty: number;
  meta?: { label: string; value: string }[] | undefined;
}

export interface CheckoutBuyerPayload {
  email: string;
  firstName: string;
  lastName: string;
  phone?: string | undefined;
  company?: string | undefined;
  address1: string;
  address2?: string | undefined;
  city: string;
  state: string;
  postcode: string;
  notes?: string | undefined;
  /** Required: the use type this order is for (content/account.ts). */
  businessType: string;
  /** Optional EIN / Tax ID. */
  taxId?: string | undefined;
  /** The Research Use Confirmation checkbox. The server requires `true`. */
  researchUseConfirmed: boolean;
  /** The terms checkbox. The server requires `true`. */
  termsAccepted: boolean;
}

/**
 * A fingerprint of everything that decides what is being charged. Same cart,
 * same checkout id — so unlocking the details and re-arming resumes the same
 * order — and a changed cart is a genuinely new checkout with a fresh id.
 */
export function cartFingerprint(items: CartItem[], totals: CartTotals): string {
  const lines = items
    .map((i) => `${i.key}:${i.qty}:${i.price}`)
    .sort()
    .join("|");
  return `${lines}#${totals.total}:${totals.discount}:${totals.shipping ?? "null"}`;
}

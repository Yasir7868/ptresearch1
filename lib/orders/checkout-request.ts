/**
 * lib/orders/checkout-request.ts — SERVER-ONLY. Turning a checkout request
 * into an order, before any card is charged.
 *
 * The payment route (app/api/payment/luqra/charge) accepts buyer details and
 * product REFERENCES, and must end up with a server-priced order row before
 * anything is charged. That step lives here, apart from the processor call.
 *
 * THE BROWSER DOES NOT SET PRICES. Every line is re-looked-up and re-priced
 * from the live catalog (lib/orders/price.ts) and the order is written, or an
 * existing unpaid one resumed, before the caller talks to a processor.
 */

import "server-only";
import { z } from "zod";
import { PricingError, priceSubmittedCart, type PricedOrderLine } from "./price";
import {
  createOrder,
  getOrderByKey,
  updateOrderBuyer,
  type OrderRecord,
} from "./store";
import type { Totals } from "@/lib/totals";
import { US_STATES } from "@/components/checkout/us-states";
import { BUSINESS_TYPES, TAX_ID_PATTERN } from "@/content/account";
import { compliance } from "@/content/compliance";

const STATE_CODES = US_STATES.map((s) => s.code);

const LineSchema = z.object({
  productId: z.number().int().positive(),
  variationId: z.number().int().positive().optional(),
  qty: z.number().int().min(1).max(999),
  meta: z
    .array(z.object({ label: z.string().max(80), value: z.string().max(500) }))
    .max(10)
    .optional(),
});

export const CheckoutBodySchema = z.object({
  checkout_id: z.string().trim().min(8).max(120),
  /** Set once an order exists for this checkout id — lets a retry resume it. */
  order_key: z.string().trim().max(120).optional(),
  buyer: z.object({
    email: z.string().trim().email().max(200),
    firstName: z.string().trim().min(1).max(80),
    lastName: z.string().trim().min(1).max(80),
    phone: z.string().trim().max(40).optional(),
    company: z.string().trim().max(160).optional(),
    address1: z.string().trim().min(4).max(200),
    address2: z.string().trim().max(120).optional(),
    city: z.string().trim().min(2).max(100),
    state: z.string().trim().refine((s) => STATE_CODES.includes(s), "Unknown state."),
    postcode: z.string().trim().regex(/^\d{5}(-\d{4})?$/, "Invalid ZIP Code."),
    notes: z.string().trim().max(500).optional(),
    businessType: z.enum(BUSINESS_TYPES, "Select a business type."),
    taxId: z
      .string()
      .trim()
      .regex(TAX_ID_PATTERN, "Enter a valid EIN / Tax ID, or leave it blank.")
      .optional(),
    researchUseConfirmed: z.literal(true, compliance.researchUseRequired),
    termsAccepted: z.literal(
      true,
      "Please read and accept the terms and conditions to proceed with your order."
    ),
  }),
  lines: z.array(LineSchema).min(1).max(100),
  coupons: z.array(z.string().trim().max(40)).max(5).optional(),
});

export type CheckoutBody = z.infer<typeof CheckoutBodySchema>;

/** The order this request refers to has already been paid for. */
export class OrderAlreadyPaidError extends Error {
  constructor() {
    super("This order has already been paid.");
    this.name = "OrderAlreadyPaidError";
  }
}

export { PricingError };

export interface PreparedCheckout {
  order: OrderRecord;
  lines: PricedOrderLine[];
  totals: Totals;
  /** The buyer as stored: the request's details with the ACCOUNT'S email. */
  buyer: CheckoutBody["buyer"];
}

/** True when a stored order holds exactly these lines at exactly these prices. */
function sameBasket(order: OrderRecord, lines: PricedOrderLine[], totals: Totals): boolean {
  if (order.totalMinor !== totals.total || order.items.length !== lines.length) {
    return false;
  }
  const signature = (
    rows: { lineKey: string; qty: number; unitPriceMinor: number }[]
  ) =>
    rows
      .map((r) => `${r.lineKey}:${r.qty}:${r.unitPriceMinor}`)
      .sort()
      .join("|");
  return signature(order.items) === signature(lines);
}

/**
 * Price the submitted cart and return the order to charge for it.
 *
 * A retry that names an order (`order_key`) resumes it — updating the buyer,
 * who may have unlocked and edited their details — instead of creating a
 * second order for the same basket. It is only resumed when it belongs to
 * this account AND still holds the same lines at the same prices; otherwise
 * the stored order would say one thing and the charge another, so a new order
 * is created instead.
 *
 * Throws `PricingError` (customer-safe message) or `OrderAlreadyPaidError`.
 */
export async function prepareCheckoutOrder(
  body: CheckoutBody,
  customer: { id: string; email: string }
): Promise<PreparedCheckout> {
  // The order belongs to the account: its email is the session's.
  const buyer = { ...body.buyer, email: customer.email };
  const attestedAt = Date.now();
  const orderCompliance = {
    customerId: customer.id,
    businessType: buyer.businessType,
    ...(buyer.taxId ? { taxId: buyer.taxId } : {}),
    researchUseConfirmedAt: attestedAt,
    termsAcceptedAt: attestedAt,
  };

  // Only the account that created an order may resume it: anyone else's key
  // is treated as unknown.
  const found = body.order_key ? getOrderByKey(body.order_key) : null;
  const existing =
    found && found.compliance?.customerId === customer.id ? found : null;
  if (existing && existing.paymentStatus === "paid") {
    throw new OrderAlreadyPaidError();
  }

  // Price from source. Nothing the browser said about money is used.
  const { lines, totals } = await priceSubmittedCart(body.lines, body.coupons ?? [], {
    id: customer.id,
    email: customer.email,
  });

  let order: OrderRecord;
  if (existing && sameBasket(existing, lines, totals)) {
    updateOrderBuyer(existing.id, buyer, orderCompliance);
    order = getOrderByKey(existing.orderKey) ?? existing;
  } else {
    order = createOrder({ buyer, compliance: orderCompliance, lines, totals });
  }

  return { order, lines, totals, buyer };
}

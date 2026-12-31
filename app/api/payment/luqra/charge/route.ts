/**
 * POST /api/payment/luqra/charge — price the cart, create the order, charge
 * the card through Luqra. One request, because Luqra's Payment API answers a
 * sale synchronously: there is no session to open first.
 *
 * WHAT ARRIVES. Buyer details and product REFERENCES (CheckoutBodySchema),
 * plus:
 *   payment_token         a one-time token Collect.js minted in the browser.
 *                         Card number, expiry and CVV never reach this server.
 *   expected_total_minor  the total the customer was looking at when they
 *                         pressed Pay.
 *
 * THE ORDER IS BUILT HERE, NOT IN THE BROWSER, and written BEFORE the card is
 * charged (lib/orders/checkout-request.ts). The amount charged is the stored
 * order's total and nothing else.
 *
 * NEVER CHARGE A FIGURE THE CUSTOMER HAS NOT SEEN. If the server's total
 * differs from `expected_total_minor` (a price changed, a stale tab), nothing
 * is charged: the route answers 409 with the server figure, the checkout shows
 * it, and the customer presses Pay again against that number.
 *
 * AN ACCOUNT IS REQUIRED (payment processor review, 2026-11-30). No customer
 * session, no order: the request is refused with 401 before anything is
 * priced. The order's email is the ACCOUNT'S email, whatever the body says.
 *
 * Outcomes:
 *   200  approved — order is `processing` / `paid`.
 *   402  declined — order stays `pending` / `unpaid`, so another card can be
 *        tried against the same order.
 *   409  repriced, already paid, or a line that can no longer be priced.
 *   502  the gateway errored or never answered. When it never answered the
 *        charge MAY have gone through, and the message says so rather than
 *        inviting a retry that could charge twice.
 */

import { after, NextResponse } from "next/server";
import { z } from "zod";
import {
  CheckoutBodySchema,
  OrderAlreadyPaidError,
  PricingError,
  prepareCheckoutOrder,
} from "@/lib/orders/checkout-request";
import { attachCheckoutSession, getOrderById, markOrderPaid } from "@/lib/orders/store";
import { recordPaymentEvent } from "@/lib/admin/payments";
import { readCustomerSession } from "@/lib/customers/session";
import { luqraConfigured } from "@/lib/luqra/config";
import { LuqraUnknownOutcomeError, luqraSale, luqraSessionId } from "@/lib/luqra/client";
import { checkoutPayment } from "@/content/site-copy";
import { syncOrderToWoo, syncUnsyncedOrders } from "@/lib/orders/woo-sync";
import { metaContextFromRequest, sendPurchaseEvent } from "@/lib/meta/capi";
import { sendTikTokPurchase, tiktokContextFromRequest } from "@/lib/tiktok/events-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BodySchema = CheckoutBodySchema.extend({
  payment_token: z.string().trim().min(8).max(200),
  expected_total_minor: z.number().int().nonnegative(),
});

/**
 * Orders with a sale in flight. A double-submitted Pay would otherwise send
 * two sales for one order before either has marked it paid. Per-process,
 * which matches how this app is deployed (one Node server, one SQLite file).
 */
const inFlight = new Set<string>();

function clientIp(request: Request): string | undefined {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || request.headers.get("x-real-ip")?.trim();
  return ip && /^[0-9a-fA-F.:]{3,45}$/.test(ip) ? ip : undefined;
}

export async function POST(request: Request) {
  if (!luqraConfigured()) {
    return NextResponse.json(
      { error: "Payment is not configured on this deployment." },
      { status: 503 }
    );
  }

  // The gate: an order can only be placed from a signed-in account.
  const customer = await readCustomerSession();
  if (!customer) {
    return NextResponse.json(
      { error: "Sign in to your account to place an order." },
      { status: 401 }
    );
  }

  let parsed;
  try {
    parsed = BodySchema.safeParse(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid checkout details." },
      { status: 400 }
    );
  }

  let prepared;
  try {
    prepared = await prepareCheckoutOrder(parsed.data, customer);
  } catch (error) {
    if (error instanceof OrderAlreadyPaidError || error instanceof PricingError) {
      // Both carry messages written for the customer.
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    console.error("[payment] luqra: could not prepare order", error);
    return NextResponse.json({ error: checkoutPayment.card.failed }, { status: 500 });
  }

  const { order, totals, buyer } = prepared;
  const orderRef = {
    order_key: order.orderKey,
    order_number: order.orderNumber,
    totals: {
      itemsSubtotal: totals.itemsSubtotal,
      discount: totals.discount,
      shipping: totals.shipping,
      total: totals.total,
      currencyMinorUnit: totals.currencyMinorUnit,
      appliedCoupons: totals.appliedCoupons,
      blockedCoupons: totals.blockedCoupons,
      unmetCoupons: totals.unmetCoupons,
      bulkUnits: totals.bulkUnits,
      bulkTier: totals.bulkTier,
    },
  };

  // The customer pressed Pay against a different number. Show them this one.
  if (order.totalMinor !== parsed.data.expected_total_minor) {
    return NextResponse.json({ ...orderRef, repriced: true }, { status: 409 });
  }

  if (inFlight.has(order.id)) {
    return NextResponse.json(
      { ...orderRef, error: checkoutPayment.card.inProgress },
      { status: 409 }
    );
  }
  inFlight.add(order.id);

  try {
    // Re-read inside the claim: a parallel request may have paid it between
    // prepareCheckoutOrder and here.
    if (getOrderById(order.id)?.paymentStatus === "paid") {
      return NextResponse.json(
        { ...orderRef, error: new OrderAlreadyPaidError().message },
        { status: 409 }
      );
    }

    let sale;
    try {
      sale = await luqraSale({
        paymentToken: parsed.data.payment_token,
        amountMinor: order.totalMinor,
        currencyMinorUnit: order.currencyMinorUnit,
        orderNumber: order.orderNumber,
        description: `Order ${order.orderNumber}`,
        ipAddress: clientIp(request),
        buyer,
      });
    } catch (error) {
      if (error instanceof LuqraUnknownOutcomeError) {
        // Money may have moved. Loud for staff, careful for the customer.
        console.error(
          `[payment] luqra: UNKNOWN OUTCOME for ${order.orderNumber} — check the Luqra panel before this order is retried`,
          error.message
        );
        return NextResponse.json(
          { ...orderRef, error: checkoutPayment.card.uncertain, uncertain: true },
          { status: 502 }
        );
      }
      throw error;
    }

    const sessionId = sale.transactionId ? luqraSessionId(sale.transactionId) : null;

    if (sale.outcome !== "approved" || !sessionId) {
      if (sale.outcome === "approved") {
        // Approved with no transaction id is not something to guess about.
        console.error(
          `[payment] luqra: approved sale for ${order.orderNumber} carried no transaction id`
        );
        return NextResponse.json(
          { ...orderRef, error: checkoutPayment.card.uncertain, uncertain: true },
          { status: 502 }
        );
      }

      console.warn(
        `[payment] luqra: ${sale.outcome} for ${order.orderNumber}: ${sale.responseText} (code ${sale.responseCode ?? "n/a"})`
      );
      if (sessionId) {
        try {
          recordPaymentEvent({
            sessionId,
            checkoutId: order.orderKey,
            orderNumber: order.orderNumber,
            event: `luqra.sale.${sale.outcome}`,
            status: "failed",
            amountMinor: order.totalMinor,
            currency: order.currency,
            email: buyer.email,
            raw: sale.raw,
          });
        } catch (error) {
          console.error("[payment] luqra: could not record failed sale", error);
        }
      }
      // The order stays pending/unpaid: the customer can try another card
      // against it. The gateway's own wording is for staff, not shown here.
      return sale.outcome === "declined"
        ? NextResponse.json(
            { ...orderRef, error: checkoutPayment.card.declined, declined: true },
            { status: 402 }
          )
        : NextResponse.json(
            { ...orderRef, error: checkoutPayment.card.failed },
            { status: 502 }
          );
    }

    // Approved. The money has moved; from here nothing may turn that into an
    // error for the customer. If a write fails it is logged and the signed
    // webhook (app/api/payment/luqra/webhook) settles the order instead.
    try {
      attachCheckoutSession(order.id, sessionId);
      recordPaymentEvent({
        sessionId,
        checkoutId: order.orderKey,
        orderNumber: order.orderNumber,
        event: "luqra.sale.approved",
        status: "succeeded",
        amountMinor: order.totalMinor,
        currency: order.currency,
        email: buyer.email,
        raw: sale.raw,
      });
      markOrderPaid({ sessionId, amountMinor: order.totalMinor });
    } catch (error) {
      console.error(
        `[payment] luqra: PAID but could not record it — ${order.orderNumber}, transaction ${sale.transactionId}`,
        error
      );
    }

    // Copy the paid order into WooCommerce once the customer has their
    // answer — that is what puts it in /admin/orders, the WooCommerce app and
    // stock. Any earlier order that did not make it goes with it.
    // Read now: the request is gone by the time after() runs.
    const metaContext = metaContextFromRequest(request);
    const tiktokContext = tiktokContextFromRequest(request);
    after(async () => {
      // Report the sale to Meta and TikTok (each a no-op unless its server
      // API is set up). Read back so the events carry what was actually paid.
      const paidOrder = getOrderById(order.id);
      if (paidOrder?.paymentStatus === "paid") {
        await Promise.all([
          sendPurchaseEvent(paidOrder, metaContext),
          sendTikTokPurchase(paidOrder, tiktokContext),
        ]);
      }
      await syncOrderToWoo(order.id);
      // Retry anything from the last day that did not make it across.
      await syncUnsyncedOrders({ maxAgeMs: 24 * 60 * 60 * 1000 });
    });

    return NextResponse.json({ ...orderRef, ok: true, session_id: sessionId });
  } catch (error) {
    console.error("[payment] luqra: charge failed", error);
    return NextResponse.json(
      { ...orderRef, error: checkoutPayment.card.failed },
      { status: 502 }
    );
  } finally {
    inFlight.delete(order.id);
  }
}

/**
 * POST /api/payment/luqra/webhook — signed transaction events from Luqra.
 *
 * The charge route already knows the outcome of every sale it makes, because
 * the Payment API answers synchronously. This endpoint is the safety net for
 * the one case that leaves a gap: the card was approved but this server could
 * not record it (a crash, a failed write). The gateway tells us again here,
 * and the order is settled from that.
 *
 * Same rules as the other callback route:
 *   1. Read the body as RAW TEXT — the signature covers the exact bytes.
 *   2. Verify `Webhook-Signature` BEFORE parsing; 401 on any mismatch. An
 *      unverified body is an attacker claiming an order was paid.
 *   3. Only then act. A sale is matched to an order by its number, and its
 *      amount must equal the order's total or the order is left alone.
 *
 * Setup: merchant panel → Settings → Webhooks → Add Endpoint, URL
 * `${SITE_URL}/api/payment/luqra/webhook`, event `transaction.sale.success`.
 * Put the signing key shown on that page in LUQRA_WEBHOOK_SIGNING_KEY.
 */

import { after, NextResponse } from "next/server";
import { sendPurchaseEvent } from "@/lib/meta/capi";
import { sendTikTokPurchase } from "@/lib/tiktok/events-api";
import { syncOrderToWoo } from "@/lib/orders/woo-sync";
import { luqraWebhookSigningKey } from "@/lib/luqra/config";
import { luqraSessionId, majorStringToMinor, verifyLuqraWebhook } from "@/lib/luqra/client";
import { recordPaymentEvent } from "@/lib/admin/payments";
import { attachCheckoutSession, getOrderByNumber, markOrderPaid } from "@/lib/orders/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface WebhookBody {
  event_id?: string;
  event_type?: string;
  event_body?: {
    transaction_id?: string;
    order_id?: string;
    currency?: string;
    billing_address?: { email?: string };
    action?: { amount?: string; action_type?: string; success?: string };
  };
}

export async function POST(request: Request) {
  const signingKey = luqraWebhookSigningKey();
  if (!signingKey) {
    return NextResponse.json({ error: "Webhooks are not configured." }, { status: 503 });
  }

  // 1 — raw bytes, before anything touches them.
  const rawBody = await request.text();

  // 2 — verify before parse.
  const isValid = verifyLuqraWebhook({
    rawBody,
    signatureHeader: request.headers.get("webhook-signature"),
    signingKey,
  });
  if (!isValid) {
    console.warn("[payment] luqra webhook rejected: bad signature");
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  // From here the sender is the gateway. Anything we cannot use gets a 200:
  // a non-2xx would only make it re-send a body that will never be usable.
  let body: WebhookBody;
  try {
    body = JSON.parse(rawBody) as WebhookBody;
  } catch {
    console.error("[payment] luqra webhook: verified body was not JSON");
    return NextResponse.json({ ok: true });
  }

  const event = body.event_body;
  if (
    body.event_type !== "transaction.sale.success" ||
    !event ||
    event.action?.success !== "1"
  ) {
    return NextResponse.json({ ok: true });
  }

  const transactionId = event.transaction_id;
  const orderNumber = event.order_id;
  if (!transactionId || !orderNumber) return NextResponse.json({ ok: true });

  // Sales made outside this site (virtual terminal, another cart) have no
  // order here. That is normal, not an error.
  const order = getOrderByNumber(orderNumber);
  if (!order) return NextResponse.json({ ok: true });

  const amountMinor = majorStringToMinor(event.action?.amount ?? "", order.currencyMinorUnit);
  const sessionId = luqraSessionId(transactionId);

  try {
    if (order.paymentStatus === "paid") {
      if (order.checkoutSessionId && order.checkoutSessionId !== sessionId) {
        // A second approved sale against an order that was already paid.
        console.error(
          `[payment] luqra webhook: ${order.orderNumber} is already paid (${order.checkoutSessionId}) but transaction ${transactionId} also succeeded — possible double charge, check the Luqra panel`
        );
      }
      return NextResponse.json({ ok: true });
    }

    if (amountMinor !== order.totalMinor) {
      console.error(
        `[payment] luqra webhook: transaction ${transactionId} is for ${event.action?.amount} but ${order.orderNumber} totals ${order.totalMinor} (minor units) — order left unpaid`
      );
      return NextResponse.json({ ok: true });
    }

    attachCheckoutSession(order.id, sessionId);
    recordPaymentEvent({
      sessionId,
      checkoutId: order.orderKey,
      orderNumber: order.orderNumber,
      event: "transaction.sale.success",
      status: "succeeded",
      amountMinor,
      currency: event.currency || order.currency,
      email: event.billing_address?.email || order.buyer.email,
      raw: rawBody,
    });
    markOrderPaid({ sessionId, amountMinor });
    after(async () => {
      // The charge route never recorded this sale, so it never told Meta
      // or TikTok either. No browser details here; the buyer's hashed details match it.
      const paidOrder = getOrderByNumber(order.orderNumber);
      if (paidOrder?.paymentStatus === "paid") {
        await Promise.all([sendPurchaseEvent(paidOrder), sendTikTokPurchase(paidOrder)]);
      }
      await syncOrderToWoo(order.id);
    });
    console.warn(
      `[payment] luqra webhook settled ${order.orderNumber} — the charge route had not recorded it`
    );
  } catch (error) {
    // A write failure IS worth a retry — the gateway should send it again.
    console.error("[payment] luqra webhook: could not record event", error);
    return NextResponse.json({ error: "Could not record event" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}

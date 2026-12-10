/**
 * POST /api/payment/reconcile — the payment status of a transaction, for the
 * confirmation page.
 *
 * A Luqra sale is settled synchronously by the charge route (and, as a safety
 * net, by the signed webhook), so there is nothing to ask the gateway: the
 * recorded payment event and the order row are the answer.
 *
 * Only the payment status is returned — never the raw gateway response, which
 * is staff-facing.
 */

import { NextResponse } from "next/server";
import { luqraConfigured } from "@/lib/luqra/config";
import { findPaymentBySession } from "@/lib/admin/payments";
import { getOrderBySession } from "@/lib/orders/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!luqraConfigured()) {
    return NextResponse.json({ error: "Payment is not configured." }, { status: 503 });
  }

  let body: { session_id?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const sessionId = body.session_id?.trim();
  if (!sessionId) {
    return NextResponse.json({ error: "session_id is required." }, { status: 400 });
  }

  // The order row is authoritative; the event record covers the moment
  // between the sale being recorded and the order being marked.
  const paid = getOrderBySession(sessionId)?.paymentStatus === "paid";
  const recorded = findPaymentBySession(sessionId);
  const status = paid ? "paid" : (recorded?.status ?? "unknown");

  return NextResponse.json({
    ok: paid,
    source: paid ? "order" : recorded ? "event" : "none",
    payment_status: status,
    status,
    order_number: recorded?.orderNumber ?? null,
  });
}

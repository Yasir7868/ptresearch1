"use server";

/**
 * Track Your Order — look an order up in this site's own order records
 * (lib/orders/store.ts) by its Order ID and the billing email together.
 *
 * Both must match. The order number is a short sequence, so on its own it
 * would let anyone page through other people's orders; and the reply is the
 * same whether the number or the email was the part that did not match.
 * Lookups are rate limited per IP for the same reason.
 *
 * What comes back is deliberately small: status, date, total, the items and
 * the destination city — not the street address, and never the order key.
 */

import { z } from "zod";
import { AdminConfigError } from "@/lib/admin/config";
import { rateLimit } from "@/lib/admin/rate-limit";
import { requestMeta } from "@/lib/admin/session";
import { findOrderForTracking } from "@/lib/orders/store";
import { trackOrderPage } from "@/content/site-copy";

export interface TrackedOrder {
  orderNumber: string;
  placedAt: number;
  status: string;
  paymentStatus: string;
  totalMinor: number;
  currencyMinorUnit: number;
  shipTo: string;
  items: { name: string; dose: string; qty: number }[];
}

export type TrackState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "found"; order: TrackedOrder };

const Schema = z.object({
  orderId: z.string().trim().min(1).max(40),
  email: z.string().trim().email().max(200),
});

export async function trackOrder(_prev: TrackState, formData: FormData): Promise<TrackState> {
  const { ip } = await requestMeta();
  const limit = rateLimit(`track-order:${ip ?? "unknown"}`, 12, 10 * 60 * 1000);
  if (!limit.allowed) return { status: "error", message: trackOrderPage.rateLimited };

  const parsed = Schema.safeParse({
    orderId: formData.get("orderid"),
    email: formData.get("order_email"),
  });
  if (!parsed.success) return { status: "error", message: trackOrderPage.notFound };

  let order;
  try {
    order = findOrderForTracking(parsed.data.orderId, parsed.data.email);
  } catch (err) {
    if (!(err instanceof AdminConfigError)) console.error("[track-order] lookup failed", err);
    return { status: "error", message: trackOrderPage.notFound };
  }
  if (!order) return { status: "error", message: trackOrderPage.notFound };

  return {
    status: "found",
    order: {
      orderNumber: order.orderNumber,
      placedAt: order.createdAt,
      status: order.status,
      paymentStatus: order.paymentStatus,
      totalMinor: order.totalMinor,
      currencyMinorUnit: order.currencyMinorUnit,
      shipTo: `${order.buyer.city}, ${order.buyer.state} ${order.buyer.postcode}`,
      items: order.items.map((item) => ({
        name: item.name,
        dose: item.dose,
        qty: item.qty,
      })),
    },
  };
}

"use server";

/**
 * Storefront-order Server Actions.
 *
 * `sendOrdersToWoo` writes paid storefront orders that WooCommerce does not
 * have yet (lib/orders/woo-sync.ts). New orders go across on their own; this
 * is for the backlog and for anything that failed while WooCommerce was down.
 * It is a deliberate button rather than something automatic because
 * WooCommerce emails the customer when an order is created as "processing",
 * and for an old order that email arrives days late.
 */

import { refresh } from "next/cache";
import { fail, ok, type ActionState } from "@/lib/admin/action-state";
import { actionError } from "@/lib/admin/actions";
import { recordActivity } from "@/lib/admin/activity";
import { authorize } from "@/lib/admin/auth";
import { syncUnsyncedOrders } from "@/lib/orders/woo-sync";

/** Per click. Each order is a slow write to WooCommerce on shared hosting. */
const BATCH = 15;

export async function sendOrdersToWoo(): Promise<ActionState> {
  try {
    const user = await authorize("orders.update");
    const results = await syncUnsyncedOrders({ limit: BATCH });

    const sent = results.filter((r) => r.status === "synced").length;
    const failed = results.find((r) => r.status === "failed");

    if (sent > 0) {
      await recordActivity({
        actor: user,
        action: "orders.sent_to_woocommerce",
        target: { type: "store", id: "storefront-orders" },
        summary: `Sent ${sent} storefront ${sent === 1 ? "order" : "orders"} to WooCommerce`,
      });
    }
    refresh();

    if (failed && failed.status === "failed") {
      return fail(
        sent > 0
          ? `Sent ${sent}, then WooCommerce refused one: ${failed.message}`
          : failed.message
      );
    }
    if (results.length === 0) return ok("Nothing to send. WooCommerce has every paid order.");
    return ok(`Sent ${sent} ${sent === 1 ? "order" : "orders"} to WooCommerce.`);
  } catch (err) {
    return actionError(err);
  }
}

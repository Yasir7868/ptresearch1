/**
 * lib/orders/woo-sync.ts — SERVER-ONLY. Copies a PAID storefront order into
 * WooCommerce.
 *
 * Orders are taken, priced and charged by this site and stored in its own
 * database (lib/orders/store.ts). WooCommerce is where everything else looks:
 * the /admin/orders screen, the WooCommerce mobile app, stock levels, order
 * emails, and shipping tools that connect to WooCommerce. A paid order that
 * never reaches WooCommerce is invisible to all of them — so every paid order
 * is written there, and its WooCommerce id is stored on the order row
 * (`orders.woo_order_id`).
 *
 * WHAT IS SENT. The order exactly as charged: this site's line prices, its
 * discount and its shipping, as fixed amounts. WooCommerce is not asked to
 * re-price anything (no `coupon_lines`), so its total always equals the
 * amount the card was charged. If the parts ever fail to add up to the charged
 * total, the difference is sent as an "Adjustment" fee line rather than left
 * for the two totals to disagree.
 *
 * NEVER TWICE. A write to WooCommerce can time out after it has landed, so a
 * blind retry could create a duplicate. Every order carries its storefront
 * key in `_pt_order_key` meta; before creating, recent WooCommerce orders for
 * the same email are checked for that key and adopted if found.
 *
 * NEVER IN THE CUSTOMER'S WAY. Callers run this after the response has been
 * sent (`after()`), and a failure is logged, not thrown: the order is paid
 * and safe here, and `syncUnsyncedOrders()` picks it up again on the next
 * order or the next visit to /admin/site-orders.
 */

import "server-only";
import { isWooConfigured, woo, WooError } from "@/lib/admin/woo/client";
import { invalidateOrders } from "@/lib/admin/woo/orders";
import { toMajorString, LUQRA_SESSION_PREFIX } from "@/lib/luqra/client";
import { getCatalog } from "@/lib/woo/catalog";
import { includedOrderLines, packWithNote } from "./included";
import {
  addIncludedOrderItem,
  getOrderById,
  listOrdersInWoo,
  listPaidOrdersMissingWoo,
  setWooOrderId,
  type OrderRecord,
} from "./store";

const KEY_META = "_pt_order_key";
/** Line meta that carries the ordered size ("10 MG"). Shown on the order. */
const SIZE_META = "Size";

interface WooOrderStub {
  id: number;
  status?: string;
  meta_data?: { key: string; value: unknown }[];
  line_items?: {
    id: number;
    product_id: number;
    variation_id: number;
    quantity: number;
    total?: string;
    meta_data?: { key: string; value: unknown }[];
  }[];
}

export type WooSyncResult =
  | { status: "synced"; wooOrderId: number; created: boolean }
  | { status: "skipped"; reason: string }
  | { status: "failed"; message: string };

/** Orders being written right now, so two triggers cannot both create one. */
const inFlight = new Set<string>();

/** Spread a discount across lines in proportion to their value, to the cent. */
function allocateDiscount(lineTotals: number[], discount: number): number[] {
  const sum = lineTotals.reduce((n, v) => n + v, 0);
  if (discount <= 0 || sum <= 0) return lineTotals.map(() => 0);
  const capped = Math.min(discount, sum);
  const shares = lineTotals.map((v) => Math.floor((v * capped) / sum));
  let left = capped - shares.reduce((n, v) => n + v, 0);
  // Hand the leftover cents to the largest lines first.
  const order = lineTotals.map((v, i) => [v, i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (left <= 0) break;
    if (shares[i]! < lineTotals[i]!) {
      shares[i]! += 1;
      left -= 1;
    }
  }
  return shares;
}

function buildWooOrder(order: OrderRecord) {
  const mu = order.currencyMinorUnit;
  const money = (minor: number) => toMajorString(minor, mu);
  const { buyer } = order;

  const lineTotals = order.items.map((i) => i.lineTotalMinor);
  const discounts = allocateDiscount(lineTotals, order.discountMinor);
  const itemsNet =
    lineTotals.reduce((n, v) => n + v, 0) - discounts.reduce((n, v) => n + v, 0);
  // What the card was charged is the truth; the parts must add up to it.
  const charged = order.amountPaidMinor ?? order.totalMinor;
  const adjustment = charged - (itemsNet + order.shippingMinor);

  const address = {
    first_name: buyer.firstName,
    last_name: buyer.lastName,
    company: buyer.company ?? "",
    address_1: buyer.address1,
    address_2: buyer.address2 ?? "",
    city: buyer.city,
    state: buyer.state,
    postcode: buyer.postcode,
    country: buyer.country ?? "US",
  };

  const packWith = packWithNote(order.subtotalMinor - order.discountMinor, order.items);

  const transactionId = order.checkoutSessionId?.startsWith(LUQRA_SESSION_PREFIX)
    ? order.checkoutSessionId.slice(LUQRA_SESSION_PREFIX.length)
    : (order.checkoutSessionId ?? "");

  return {
    status: "processing",
    set_paid: true,
    currency: order.currency,
    payment_method: "luqra",
    payment_method_title: "Credit card (Luqra)",
    transaction_id: transactionId,
    customer_note: buyer.notes ?? "",
    billing: { ...address, email: buyer.email, phone: buyer.phone ?? "" },
    shipping: address,
    line_items: order.items.map((item, i) => ({
      // A product that has since left the catalog still gets a named line.
      ...(item.productId ? { product_id: item.productId } : { name: item.name }),
      ...(item.variationId ? { variation_id: item.variationId } : {}),
      quantity: item.qty,
      subtotal: money(item.lineTotalMinor),
      total: money(item.lineTotalMinor - discounts[i]!),
      // THE SIZE MUST BE WRITTEN EXPLICITLY. A line created through the REST
      // API with a variation_id does not get the variation's attributes the
      // way a WooCommerce checkout line does, so without this the order shows
      // the product and not which size was bought.
      meta_data: [
        ...(item.dose ? [{ key: SIZE_META, value: item.dose }] : []),
        ...(item.meta ?? []).map((m) => ({ key: m.label, value: m.value })),
      ],
    })),
    shipping_lines: [
      {
        method_id: order.shippingMinor > 0 ? "flat_rate" : "free_shipping",
        method_title: order.shippingMinor > 0 ? "Shipping" : "Free shipping",
        total: money(order.shippingMinor),
      },
    ],
    ...(adjustment !== 0
      ? { fee_lines: [{ name: "Adjustment", total: money(adjustment), tax_status: "none" }] }
      : {}),
    meta_data: [
      { key: KEY_META, value: order.orderKey },
      { key: "_pt_order_number", value: order.orderNumber },
      { key: "Storefront order", value: order.orderNumber },
      ...(order.coupons.length
        ? [{ key: "Coupons used", value: order.coupons.join(", ") }]
        : []),
      ...(order.bulkTier ? [{ key: "Bulk tier", value: order.bulkTier }] : []),
      // For the packer: the included bottles this order qualifies for that
      // are not already a no-charge line on it.
      ...(packWith.length
        ? [{ key: "Pack with shipment", value: packWith.join(", ") }]
        : []),
      ...(order.compliance
        ? [
            { key: "Business type", value: order.compliance.businessType },
            ...(order.compliance.taxId
              ? [{ key: "EIN / Tax ID", value: order.compliance.taxId }]
              : []),
            {
              key: "Research use confirmed",
              value: new Date(order.compliance.researchUseConfirmedAt).toISOString(),
            },
          ]
        : []),
    ],
  };
}

/** A WooCommerce order already carrying this storefront order's key, if any. */
async function findExisting(order: OrderRecord): Promise<number | null> {
  const found = await woo<WooOrderStub[]>("/orders", {
    query: {
      search: order.buyer.email,
      // A little before the order was created here, to allow for clock skew.
      after: new Date(order.createdAt - 10 * 60_000).toISOString(),
      per_page: 50,
      orderby: "date",
      order: "desc",
    },
  });
  const match = found.find((o) =>
    o.meta_data?.some((m) => m.key === KEY_META && m.value === order.orderKey)
  );
  return match?.id ?? null;
}

/**
 * Write one paid order into WooCommerce. Safe to call any number of times:
 * an order that already has a WooCommerce id is left alone.
 */
export async function syncOrderToWoo(orderId: string): Promise<WooSyncResult> {
  if (!isWooConfigured()) {
    return { status: "skipped", reason: "WooCommerce is not connected (WOO_CONSUMER_KEY / WOO_CONSUMER_SECRET)." };
  }
  if (inFlight.has(orderId)) return { status: "skipped", reason: "Already being sent." };
  inFlight.add(orderId);

  try {
    const order = getOrderById(orderId);
    if (!order) return { status: "skipped", reason: "Order not found." };
    if (order.paymentStatus !== "paid") return { status: "skipped", reason: "Order is not paid." };
    if (order.wooOrderId) {
      return { status: "synced", wooOrderId: order.wooOrderId, created: false };
    }

    const existing = await findExisting(order);
    if (existing) {
      setWooOrderId(order.id, existing);
      return { status: "synced", wooOrderId: existing, created: false };
    }

    const created = await woo<WooOrderStub>("/orders", {
      method: "POST",
      body: buildWooOrder(order),
      timeoutMs: 45_000,
    });
    if (!created?.id) {
      throw new WooError("bad_response", "WooCommerce did not return the new order's id.");
    }
    setWooOrderId(order.id, created.id);
    invalidateOrders();
    console.log(`[orders] ${order.orderNumber} written to WooCommerce as #${created.id}`);
    return { status: "synced", wooOrderId: created.id, created: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error(`[orders] could not write order ${orderId} to WooCommerce: ${message}`);
    return { status: "failed", message };
  } finally {
    inFlight.delete(orderId);
  }
}

/**
 * Add the ordered size to WooCommerce orders that were written before sizes
 * were sent (2026-12-15). Idempotent: a line that already shows a size is
 * left alone, so it is safe to run on every server start. Changes line meta
 * only — no status change, no stock change, no customer email.
 */
export async function repairWooLineSizes(limit = 200): Promise<number> {
  if (!isWooConfigured()) return 0;
  let repaired = 0;

  for (const order of listOrdersInWoo(limit)) {
    if (!order.wooOrderId || !order.items.some((i) => i.dose)) continue;
    try {
      const remote = await woo<WooOrderStub>(`/orders/${order.wooOrderId}`);
      const claimed = new Set<number>();
      const updates: { id: number; meta_data: { key: string; value: string }[] }[] = [];

      for (const item of order.items) {
        if (!item.dose) continue;
        const line = (remote.line_items ?? []).find(
          (l) =>
            !claimed.has(l.id) &&
            l.quantity === item.qty &&
            (item.variationId
              ? l.variation_id === item.variationId
              : l.product_id === item.productId)
        );
        if (!line) continue;
        claimed.add(line.id);
        if (line.meta_data?.some((m) => m.key === SIZE_META)) continue;
        updates.push({ id: line.id, meta_data: [{ key: SIZE_META, value: item.dose }] });
      }

      if (updates.length > 0) {
        await woo(`/orders/${order.wooOrderId}`, {
          method: "PUT",
          body: { line_items: updates },
          timeoutMs: 45_000,
        });
        repaired += 1;
      }
    } catch (error) {
      console.error(
        `[orders] could not add sizes to WooCommerce order #${order.wooOrderId}: ${
          error instanceof Error ? error.message : "unknown error"
        }`
      );
      // WooCommerce is struggling; try again on the next start.
      break;
    }
  }

  if (repaired > 0) {
    invalidateOrders();
    console.log(`[orders] added sizes to ${repaired} WooCommerce orders`);
  }
  return repaired;
}

let sizeRepairStarted = false;

/** Run the size repair once per server process. */
export function repairWooLineSizesOnce(): Promise<number> {
  if (sizeRepairStarted) return Promise.resolve(0);
  sizeRepairStarted = true;
  return repairWooLineSizes();
}

/**
 * Add the included no-charge line (the Klow Blend on orders of $150+) to
 * orders paid before the site wrote that line itself (2026-12-31), where the
 * WooCommerce order is still "processing" — not yet shipped, so the packer
 * and ShipStation still need it. Shipped, cancelled and refunded orders are
 * left alone. Idempotent: an order that already has the line, here or in
 * WooCommerce, is not given another. Adds a line item only — no status
 * change, no customer email, no change to the total.
 */
export async function addIncludedLinesToProcessingOrders(limit = 200): Promise<number> {
  if (!isWooConfigured()) return 0;
  let added = 0;
  const catalog = await getCatalog();
  const byId = new Map(catalog.map((p) => [p.productId, p]));

  for (const order of listOrdersInWoo(limit)) {
    if (!order.wooOrderId || order.paymentStatus !== "paid") continue;
    const missing = includedOrderLines(order.subtotalMinor - order.discountMinor).filter(
      (g) => !order.items.some((i) => i.productId === g.productId && i.unitPriceMinor === 0)
    );
    if (missing.length === 0) continue;

    try {
      const remote = await woo<WooOrderStub>(`/orders/${order.wooOrderId}`);
      if (remote.status !== "processing") continue;

      for (const gift of missing) {
        const product = byId.get(gift.productId);
        if (!product || product.kind === "variable") continue;
        const inWoo = (remote.line_items ?? []).some(
          (l) => l.product_id === gift.productId && Number(l.total ?? 0) === 0
        );
        if (!inWoo) {
          await woo(`/orders/${order.wooOrderId}`, {
            method: "PUT",
            body: {
              line_items: [
                { product_id: gift.productId, quantity: 1, subtotal: "0.00", total: "0.00" },
              ],
            },
            timeoutMs: 45_000,
          });
        }
        const dose = product.size ?? "";
        addIncludedOrderItem(order.id, {
          lineKey: `${product.sku}__${dose}__included`,
          sku: product.sku,
          name: product.displayName,
          dose,
          productId: product.productId,
        });
        added += 1;
        console.log(
          `[orders] added included ${gift.name} to ${order.orderNumber} (WooCommerce #${order.wooOrderId})`
        );
      }
    } catch (error) {
      console.error(
        `[orders] could not add the included line to WooCommerce order #${order.wooOrderId}: ${
          error instanceof Error ? error.message : "unknown error"
        }`
      );
      break;
    }
  }

  if (added > 0) invalidateOrders();
  return added;
}

let includedBackfillStarted = false;

/** Run the included-line backfill once per server process. */
export function addIncludedLinesOnce(): Promise<number> {
  if (includedBackfillStarted) return Promise.resolve(0);
  includedBackfillStarted = true;
  return addIncludedLinesToProcessingOrders();
}

/**
 * Send paid orders WooCommerce does not have yet, oldest first. Stops at the
 * first failure: if WooCommerce is down, hammering it helps nobody.
 *
 * `maxAgeMs` limits it to recently paid orders. The automatic retry after
 * each new order uses that, because WooCommerce emails the customer when an
 * order is created — right for an order from the last day, a surprise for one
 * from last month. Older ones are sent deliberately, from /admin/site-orders.
 */
export async function syncUnsyncedOrders(
  options: { limit?: number; maxAgeMs?: number } = {}
): Promise<WooSyncResult[]> {
  if (!isWooConfigured()) {
    return [
      {
        status: "failed",
        message:
          "WooCommerce is not connected. Set WOO_CONSUMER_KEY and WOO_CONSUMER_SECRET on the server.",
      },
    ];
  }
  const paidSince = options.maxAgeMs ? Date.now() - options.maxAgeMs : 0;
  const results: WooSyncResult[] = [];
  for (const order of listPaidOrdersMissingWoo(options.limit ?? 10, paidSince)) {
    const result = await syncOrderToWoo(order.id);
    results.push(result);
    if (result.status === "failed") break;
  }
  return results;
}

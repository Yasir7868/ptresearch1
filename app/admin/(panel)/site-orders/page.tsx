/**
 * /admin/site-orders — orders taken on THIS storefront.
 *
 * Distinct from /admin/orders, which reads WooCommerce. These are the orders
 * this Next.js site priced, charged through Luqra and stored in the admin
 * database (lib/orders/store.ts). Every paid order is also written into
 * WooCommerce (lib/orders/woo-sync.ts); the WooCommerce column shows whether
 * that has happened, and the button sends any that are still waiting.
 *
 * Reuses the `orders.view` permission: same job, different source.
 */

import type { Metadata } from "next";
import { after } from "next/server";
import { addIncludedLinesOnce, repairWooLineSizesOnce } from "@/lib/orders/woo-sync";
import Link from "next/link";
import { requirePermission } from "@/lib/admin/auth";
import {
  countPaidOrdersMissingWoo,
  listOrders,
  type OrderStatus,
} from "@/lib/orders/store";
import { isWooConfigured } from "@/lib/admin/woo/client";
import { packWithNote } from "@/lib/orders/included";
import { SendToWooButton } from "@/components/admin/orders/SendToWooButton";
import { PageHeader } from "@/components/admin/PageHeader";
import { Pagination, hrefWith } from "@/components/admin/Pagination";
import { formatMinor } from "@/components/checkout/money";
import { LocalTime } from "@/components/admin/LocalTime";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Storefront orders" };

const PER_PAGE = 25;

const STATUS_TABS: { label: string; value: OrderStatus | "" }[] = [
  { label: "All", value: "" },
  { label: "Paid", value: "processing" },
  { label: "Awaiting payment", value: "pending" },
  { label: "Failed", value: "failed" },
  { label: "Cancelled", value: "cancelled" },
];

/** Payment state drives the pill — it is what staff are actually scanning for. */
function paymentTone(status: string): string {
  if (status === "paid") return "border-ok/30 bg-ok/10 text-ok";
  if (status === "failed") return "border-error/30 bg-error/10 text-error";
  return "border-hairline bg-paper text-ink-muted";
}

export default async function SiteOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; status?: string }>;
}) {
  await requirePermission("orders.view");

  const params = await searchParams;
  const page = Math.max(1, Number(params.page) || 1);
  const status = STATUS_TABS.some((t) => t.value === params.status)
    ? (params.status as OrderStatus | "")
    : "";

  const { orders, total } = listOrders({
    limit: PER_PAGE,
    offset: (page - 1) * PER_PAGE,
    ...(status ? { status } : {}),
  });

  // Orders written to WooCommerce before sizes were sent get theirs added,
  // once per server start, after this page has been served.
  after(async () => {
    await repairWooLineSizesOnce();
    await addIncludedLinesOnce();
  });

  const waiting = countPaidOrdersMissingWoo();
  const wooConnected = isWooConfigured();

  return (
    <>
      <PageHeader
        title="Storefront orders"
        description="Orders placed on this site and charged through Luqra. Paid orders are copied into WooCommerce, where they also appear under Orders."
      />

      {waiting > 0 ? (
        <div className="soft-card mt-6 flex flex-wrap items-center justify-between gap-4 px-4 py-4">
          <div className="max-w-xl">
            <p className="text-[15px] font-medium text-ink">
              {waiting} paid {waiting === 1 ? "order is" : "orders are"} not in WooCommerce yet
            </p>
            <p className="mt-1 text-[13px] leading-relaxed text-ink-muted">
              {wooConnected
                ? "Sending creates each one in WooCommerce as Processing. WooCommerce reduces stock and may email the customer its order confirmation."
                : "WooCommerce is not connected on this server, so orders cannot be sent. Set WOO_CONSUMER_KEY and WOO_CONSUMER_SECRET."}
            </p>
          </div>
          {wooConnected ? <SendToWooButton waiting={waiting} /> : null}
        </div>
      ) : null}

      <nav className="mt-6 flex flex-wrap gap-2" aria-label="Filter by status">
        {STATUS_TABS.map((tab) => (
          <Link
            key={tab.label}
            href={hrefWith("/admin/site-orders", {
              ...(tab.value ? { status: tab.value } : {}),
            })}
            className={cn(
              "rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition-colors",
              status === tab.value
                ? "border-green bg-green/5 text-green"
                : "border-hairline text-ink-muted hover:border-ink-muted/40"
            )}
          >
            {tab.label}
          </Link>
        ))}
      </nav>

      {orders.length === 0 ? (
        <p className="mt-10 text-sm text-ink-muted">
          No storefront orders yet.
        </p>
      ) : (
        <div className="ledger-card mt-6 overflow-x-auto">
          <table className="ledger-table w-full">
            <thead>
              <tr>
                <th>Order</th>
                <th>Placed</th>
                <th>Customer</th>
                <th>Business type</th>
                <th>Payment</th>
                <th>WooCommerce</th>
                <th className="num">Items</th>
                <th className="num">Total</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr key={order.id}>
                  <td>
                    <span className="batch-id text-green">
                      {order.orderNumber}
                    </span>
                    {/* What was bought, size included — the size is what
                        tells two vials of the same compound apart. */}
                    {order.items.map((item) => (
                      <span
                        key={item.lineKey}
                        className="mt-1 block text-[12px] text-ink-muted"
                      >
                        {item.qty} × {item.name}
                        {item.dose ? (
                          <span className="font-medium text-ink"> {item.dose}</span>
                        ) : null}
                      </span>
                    ))}
                    {/* The advertised included bottles this order qualifies
                        for, so the packer does not work out the rule by hand. */}
                    {order.paymentStatus === "paid" &&
                    packWithNote(order.subtotalMinor - order.discountMinor, order.items).length > 0 ? (
                      <span className="mt-1 block text-[12px] text-ink-muted">
                        Pack with shipment:{" "}
                        <span className="font-medium text-ink">
                          {packWithNote(order.subtotalMinor - order.discountMinor, order.items).join(", ")}
                        </span>
                      </span>
                    ) : null}
                  </td>
                  <td className="text-ink-muted">
                    <LocalTime value={order.createdAt} />
                  </td>
                  <td>
                    <span className="block text-ink">
                      {order.buyer.firstName} {order.buyer.lastName}
                    </span>
                    <span className="block text-[12px] text-ink-muted">
                      {order.buyer.email}
                    </span>
                    <span className="block text-[12px] text-ink-muted">
                      {order.buyer.city}, {order.buyer.state}
                    </span>
                  </td>
                  <td>
                    {/* What the buyer attested to at checkout. Orders taken
                        before accounts existed carry none of it. */}
                    {order.compliance ? (
                      <>
                        <span className="block text-ink">
                          {order.compliance.businessType}
                        </span>
                        <span className="block text-[12px] text-ink-muted">
                          {order.compliance.taxId
                            ? `EIN / Tax ID ${order.compliance.taxId}`
                            : "No EIN / Tax ID"}
                        </span>
                        <span className="block text-[12px] text-ink-muted">
                          Research use confirmed
                        </span>
                      </>
                    ) : (
                      <span className="text-ink-muted">—</span>
                    )}
                  </td>
                  <td>
                    <span
                      className={cn(
                        "inline-block rounded-full border px-2.5 py-1 text-[12px] font-medium",
                        paymentTone(order.paymentStatus)
                      )}
                    >
                      {order.paymentStatus}
                    </span>
                    {order.bulkTier ? (
                      <span className="mt-1 block text-[12px] text-ink-muted">
                        {order.bulkTier} · {order.bulkUnits} units
                      </span>
                    ) : null}
                  </td>
                  <td>
                    {order.wooOrderId ? (
                      <Link
                        href={`/admin/orders/${order.wooOrderId}`}
                        className="font-medium text-green underline underline-offset-2"
                      >
                        #{order.wooOrderId}
                      </Link>
                    ) : order.paymentStatus === "paid" ? (
                      <span className="text-[13px] text-ink-muted">Not sent yet</span>
                    ) : (
                      <span className="text-ink-muted">—</span>
                    )}
                  </td>
                  <td className="num text-ink">
                    {order.items.reduce((n, i) => n + i.qty, 0)}
                  </td>
                  <td className="num text-ink">
                    {formatMinor(order.totalMinor, order.currencyMinorUnit)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Pagination
        path="/admin/site-orders"
        params={status ? { status } : {}}
        page={page}
        perPage={PER_PAGE}
        total={total}
        totalPages={Math.max(1, Math.ceil(total / PER_PAGE))}
        noun="orders"
      />
    </>
  );
}

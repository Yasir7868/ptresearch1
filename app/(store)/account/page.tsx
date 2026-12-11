/**
 * /account — the customer account.
 *
 * Signed out: the sign-in / create-account panel (the same one that gates
 * /checkout). Signed in: the account's details, its business type and
 * optional EIN / Tax ID, and the orders placed with it.
 *
 * Reads the session cookie, so it is never prerendered, and it is kept out of
 * search indexes.
 */

import type { Metadata } from "next";
import Link from "next/link";
import { accountCopy } from "@/content/account";
import { trackOrderPage } from "@/content/site-copy";
import { readCustomerSession } from "@/lib/customers/session";
import { listOrdersForCustomer, type OrderRecord } from "@/lib/orders/store";
import { configuredProviders } from "@/lib/customers/oauth";
import { listIdentityProviders } from "@/lib/customers/store";
import { AuthPanel } from "@/components/account/AuthPanel";
import { BusinessDetailsForm } from "@/components/account/BusinessDetailsForm";
import { signOutAccount } from "./actions";
import { Button } from "@/components/ui/button";
import { formatMinor } from "@/components/checkout/money";

export const metadata: Metadata = {
  title: accountCopy.title,
  description: accountCopy.metaDescription,
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

const DATE = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "short",
  day: "numeric",
  timeZone: "America/New_York",
});

function loadOrders(customerId: string): OrderRecord[] {
  try {
    return listOrdersForCustomer(customerId);
  } catch {
    return [];
  }
}

function loadIdentityProviders(customerId: string): string[] {
  try {
    return listIdentityProviders(customerId);
  } catch {
    return [];
  }
}

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; error?: string }>;
}) {
  const customer = await readCustomerSession();
  const { mode, error } = await searchParams;

  if (!customer) {
    return (
      <main className="mx-auto w-full max-w-2xl px-4 py-14 md:px-6 md:py-20">
        <div className="hairline-b mt-2 mb-10 pb-6">
          <h1 className="text-[clamp(1.9rem,3.4vw,3rem)]">{accountCopy.title}</h1>
        </div>
        <AuthPanel
          next="/checkout"
          initialMode={mode === "register" ? "register" : "signin"}
          providers={configuredProviders()}
          notice={error ? accountCopy.errors.oauth[error] : undefined}
        />
      </main>
    );
  }

  const orders = loadOrders(customer.id);
  const methods = [
    ...(customer.hasPassword ? [accountCopy.signInMethodPassword] : []),
    ...loadIdentityProviders(customer.id).map((p) => accountCopy.providerNames[p] ?? p),
  ];
  const details: { label: string; value: string }[] = [
    { label: accountCopy.nameLabel, value: `${customer.firstName} ${customer.lastName}` },
    { label: accountCopy.emailLabel, value: customer.email },
    { label: accountCopy.memberSinceLabel, value: DATE.format(customer.createdAt) },
    { label: accountCopy.signInMethodsLabel, value: methods.join(", ") },
  ];

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-14 md:px-6 md:py-20">
      <div className="hairline-b mt-2 mb-10 flex flex-wrap items-end justify-between gap-4 pb-6">
        <h1 className="text-[clamp(1.9rem,3.4vw,3rem)]">{accountCopy.title}</h1>
        <form action={signOutAccount}>
          <input type="hidden" name="next" value="/account" />
          <Button type="submit" variant="outline" className="h-10 px-5 text-sm">
            {accountCopy.signOut}
          </Button>
        </form>
      </div>

      <section aria-labelledby="account-details" className="plate">
        <div className="plate-field flex flex-col gap-6 p-6 md:p-8">
          <h2 id="account-details" className="text-[1.4rem]">
            {accountCopy.detailsHeading}
          </h2>
          <dl className="grid gap-4 sm:grid-cols-2">
            {details.map((row) => (
              <div key={row.label}>
                <dt className="micro-label">{row.label}</dt>
                <dd className="mt-1 text-[15px] break-words text-ink">{row.value}</dd>
              </div>
            ))}
          </dl>
          <div className="hairline-t pt-6">
            <BusinessDetailsForm
              businessType={customer.businessType}
              taxId={customer.taxId ?? ""}
            />
          </div>
        </div>
      </section>

      <section aria-labelledby="account-orders" className="mt-12">
        <h2 id="account-orders" className="text-[1.4rem]">
          {accountCopy.ordersHeading}
        </h2>

        {orders.length === 0 ? (
          <div className="mt-5 flex flex-col items-start gap-4">
            <p className="text-[15px] text-ink-muted">{accountCopy.ordersEmpty}</p>
            <Button asChild className="h-10 px-6">
              <Link href="/catalog">{accountCopy.ordersShop}</Link>
            </Button>
          </div>
        ) : (
          <div className="mt-5 overflow-x-auto rounded-xl border border-hairline bg-surface">
            <table className="w-full min-w-[520px] text-left text-[14px]">
              <thead>
                <tr className="border-b border-hairline text-ink-muted">
                  <th className="px-4 py-3 font-medium">{accountCopy.orderColumns.order}</th>
                  <th className="px-4 py-3 font-medium">{accountCopy.orderColumns.placed}</th>
                  <th className="px-4 py-3 font-medium">{accountCopy.orderColumns.status}</th>
                  <th className="px-4 py-3 text-right font-medium">
                    {accountCopy.orderColumns.total}
                  </th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id} className="border-b border-hairline last:border-0">
                    <td className="data-num px-4 py-3 text-ink">{order.orderNumber}</td>
                    <td className="px-4 py-3 text-ink-muted">{DATE.format(order.createdAt)}</td>
                    <td className="px-4 py-3 text-ink">
                      {trackOrderPage.statuses[order.status] ?? order.status}
                    </td>
                    <td className="data-num px-4 py-3 text-right text-ink">
                      {formatMinor(order.totalMinor, order.currencyMinorUnit)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/order-received?order=${encodeURIComponent(order.orderKey)}`}
                        className="font-medium text-green underline underline-offset-2 hover:text-green-deep"
                      >
                        {accountCopy.viewOrder}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}

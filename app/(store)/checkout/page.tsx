/**
 * /checkout — order details, then the payment processor's embedded card
 * surface (components/checkout/GatewayPayment.tsx).
 *
 * GATED BY ACCOUNT (payment processor review, 2026-11-30): an account with a
 * password is required before an order can be placed. A signed-out visitor
 * gets the sign-in / create-account panel beside their order summary; the
 * checkout form only renders once there is a customer session, and the
 * payment route enforces the same rule on the server.
 *
 * Server component so the gateway's readiness is decided server-side:
 * `gatewayConfigured()` reads server-only env, and only the boolean crosses
 * to the client. The merchant token never leaves the server.
 *
 * Deployments without gateway credentials render the same form with payment
 * disabled and a plain notice, rather than a button that cannot charge.
 */

import type { Metadata } from "next";
import { checkoutPage } from "@/content/site-copy";
import { CheckoutForm } from "@/components/checkout/CheckoutForm";
import { CheckoutGate } from "@/components/checkout/CheckoutGate";
import { gatewayConfigured } from "@/lib/gateway/config";
import { readCustomerSession } from "@/lib/customers/session";
import { configuredProviders } from "@/lib/customers/oauth";

export const metadata: Metadata = {
  title: checkoutPage.title,
  description: checkoutPage.paymentMethod.description,
};

// Gateway readiness is environment state, not build state.
export const dynamic = "force-dynamic";

export default async function CheckoutPage() {
  const customer = await readCustomerSession();

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-14 md:px-6 md:py-20">
      <div className="hairline-b mt-2 mb-10 pb-6">
        <h1 className="text-[clamp(1.9rem,3.4vw,3rem)]">{checkoutPage.title}</h1>
      </div>

      {customer ? (
        <CheckoutForm
          paymentEnabled={gatewayConfigured()}
          customer={{
            email: customer.email,
            firstName: customer.firstName,
            lastName: customer.lastName,
            businessType: customer.businessType,
            taxId: customer.taxId ?? "",
          }}
        />
      ) : (
        <CheckoutGate providers={configuredProviders()} />
      )}
    </main>
  );
}

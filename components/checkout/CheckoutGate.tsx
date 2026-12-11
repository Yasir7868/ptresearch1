"use client";

/**
 * CheckoutGate — what /checkout shows a signed-out visitor: the sign-in /
 * create-account panel on the left, their order summary on the right.
 *
 * An account with a password is required before an order can be placed. The
 * cart is kept in the browser, so it is still there once they have signed in
 * and landed back on /checkout.
 */

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useCart } from "@/lib/cart";
import { cartPage } from "@/content/site-copy";
import { AuthPanel } from "@/components/account/AuthPanel";
import type { SocialProviders } from "@/components/account/SocialButtons";
import { OrderSummary } from "@/components/checkout/OrderSummary";
import { CouponField } from "@/components/checkout/CouponField";
import { useCartReady } from "@/components/checkout/useCartReady";
import { FadeIn } from "@/components/motion/FadeIn";

export function CheckoutGate({ providers }: { providers: SocialProviders }) {
  const { items } = useCart();
  const ready = useCartReady();

  if (!ready) {
    return (
      <div aria-busy="true" className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="flex flex-col gap-4">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-40 w-full" />
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <FadeIn className="flex min-h-[40vh] flex-col items-center justify-center gap-4 py-24 text-center">
        <p className="text-[15px] text-ink-muted">{cartPage.empty}</p>
        <Button asChild className="mt-2 h-10 px-6">
          <Link href="/catalog">{cartPage.returnToShop}</Link>
        </Button>
      </FadeIn>
    );
  }

  return (
    <FadeIn>
      <div className="grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
        <AuthPanel next="/checkout" initialMode="register" providers={providers} />
        {/* A code entered here stays in the cart through sign-in. */}
        <OrderSummary coupon={<CouponField variant="checkout" />} />
      </div>
    </FadeIn>
  );
}

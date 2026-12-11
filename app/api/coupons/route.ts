/**
 * POST /api/coupons — look up a coupon code for the cart.
 *
 * Body: { code: string }. Answers { rule } (a CouponRule, lib/totals.ts) or
 * { error } with WooCommerce's wording. The cart then checks the cart-side
 * conditions (minimum spend, eligible products) itself and prices with the
 * rule; the payment route looks every code up again and re-prices, so nothing
 * returned here decides what a customer is charged.
 *
 * Rate-limited per address: codes are short, and this would otherwise be an
 * open oracle for guessing them.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { lookupCoupon } from "@/lib/coupons/woo";
import { readCustomerSession } from "@/lib/customers/session";
import { rateLimit } from "@/lib/admin/rate-limit";
import { cartPage } from "@/content/site-copy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BodySchema = z.object({ code: z.string().trim().min(1).max(40) });

function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip")?.trim() || "unknown";
}

export async function POST(request: Request) {
  const limit = rateLimit(`coupon:${clientKey(request)}`, 20, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: cartPage.couponErrors.tooMany },
      { status: 429, headers: { "Retry-After": String(Math.ceil(limit.retryAfterMs / 1000)) } }
    );
  }

  let parsed;
  try {
    parsed = BodySchema.safeParse(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (!parsed.success) {
    return NextResponse.json({ error: cartPage.couponNotFound("") }, { status: 400 });
  }

  const customer = await readCustomerSession();
  const result = await lookupCoupon(parsed.data.code, {
    customer: customer ? { id: customer.id, email: customer.email } : null,
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.reason },
      { status: result.unavailable ? 503 : 422 }
    );
  }
  return NextResponse.json(
    { rule: result.rule },
    { headers: { "Cache-Control": "no-store" } }
  );
}

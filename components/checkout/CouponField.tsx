"use client";

/**
 * CouponField — coupon entry for /cart and /checkout, one component so the
 * two never disagree about what a code does.
 *
 * Codes are WooCommerce coupons (WP admin → Marketing → Coupons), looked up
 * through the cart adapter (lib/cart.tsx → /api/coupons). Errors are
 * WooCommerce's own wording, from content/site-copy.ts.
 *
 * Not a <form>: on /checkout it sits inside the checkout form, and forms do
 * not nest. Enter in the input applies the code and never submits the page.
 *
 *   variant="cart"      always open; the cart page's labels.
 *   variant="checkout"  folded behind "Add coupon code" until opened or a
 *                       code is in the cart; locked while the card step is
 *                       live (`disabled`), like the rest of the details.
 */

import { useId, useState, type KeyboardEvent } from "react";
import { TagIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCart } from "@/lib/cart";
import { track } from "@/lib/analytics";
import { cartPage, checkoutPage } from "@/content/site-copy";
import { cn } from "@/lib/utils";

export function CouponField({
  variant,
  disabled = false,
  className,
}: {
  variant: "cart" | "checkout";
  disabled?: boolean;
  className?: string;
}) {
  const { totals, applyCoupon, removeCoupon } = useCart();
  const inputId = useId();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [opened, setOpened] = useState(false);

  const copy =
    variant === "cart"
      ? { placeholder: cartPage.couponPlaceholder, apply: cartPage.applyCoupon }
      : { placeholder: checkoutPage.couponPlaceholder, apply: checkoutPage.couponApply };

  // Every code in the cart, whether it is discounting, held back by bulk
  // pricing, or waiting for the cart to qualify — each can be removed.
  const codes = [
    ...new Set([
      ...totals.appliedCoupons,
      ...totals.unmetCoupons.map((c) => c.code),
    ]),
  ];
  const open = variant === "cart" || opened || codes.length > 0;

  const submit = () => {
    const trimmed = code.trim();
    if (!trimmed || applying || disabled) return;
    setApplying(true);
    applyCoupon(trimmed)
      .then(() => {
        track("coupon_applied", { code: trimmed.toUpperCase() });
        setCode("");
        setError(null);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : cartPage.couponNotFound(trimmed));
      })
      .finally(() => setApplying(false));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    submit();
  };

  if (!open) {
    return (
      <div className={className}>
        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpened(true)}
          aria-expanded={false}
          className="inline-flex cursor-pointer items-center gap-1.5 text-[14px] font-medium text-green underline underline-offset-2 transition-colors hover:text-green-deep disabled:cursor-not-allowed disabled:text-ink-muted"
        >
          <TagIcon className="size-3.5" aria-hidden />
          {checkoutPage.couponToggle}
        </button>
      </div>
    );
  }

  return (
    <div className={className}>
      <div className="flex gap-2">
        <label htmlFor={inputId} className="sr-only">
          {copy.placeholder}
        </label>
        <Input
          id={inputId}
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            if (error) setError(null);
          }}
          onKeyDown={onKeyDown}
          placeholder={copy.placeholder}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={40}
          disabled={disabled}
          className={cn(
            "data-num uppercase placeholder:normal-case",
            variant === "cart" ? "h-9" : "h-10 bg-surface"
          )}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${inputId}-error` : undefined}
        />
        <Button
          type="button"
          variant="outline"
          onClick={submit}
          className={cn("shrink-0 px-4", variant === "cart" ? "h-9" : "h-10")}
          disabled={disabled || applying || code.trim().length === 0}
          aria-busy={applying || undefined}
        >
          {copy.apply}
        </Button>
      </div>

      {error && (
        <p id={`${inputId}-error`} role="alert" className="mt-2 text-[13px] text-destructive">
          {error}
        </p>
      )}

      {codes.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label="Applied coupons">
          {codes.map((c) => (
            <li
              key={c}
              className="batch-id inline-flex items-center gap-1.5 rounded-full border border-hairline bg-bg px-2.5 py-1 text-ink"
            >
              {c}
              <button
                type="button"
                aria-label={`Remove coupon ${c}`}
                disabled={disabled}
                className="cursor-pointer text-ink-muted transition-colors hover:text-ink disabled:cursor-not-allowed"
                onClick={() => void removeCoupon(c)}
              >
                <XIcon className="size-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

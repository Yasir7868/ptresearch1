"use client";

/**
 * TrackOrderForm — the order lookup on /track-order: Order ID + Billing email,
 * "Track", framed as a soft specimen record card. It looks the order up in
 * this site's own records (app/(store)/track-order/actions.ts) and prints its
 * status, date, total, items and destination underneath.
 */

import { useActionState } from "react";
import Link from "next/link";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { contactInfo, trackOrderPage } from "@/content/site-copy";
import { accountCopy } from "@/content/account";
import { formatMinor } from "@/components/checkout/money";
import { trackOrder, type TrackState } from "@/app/(store)/track-order/actions";

const fieldLabel = "micro-label";
const IDLE: TrackState = { status: "idle" };

const DATE = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "long",
  day: "numeric",
  timeZone: "America/New_York",
});

export function TrackOrderForm() {
  const [state, action, pending] = useActionState(trackOrder, IDLE);

  return (
    <div className="flex flex-col gap-8">
      <div className="plate">
        <form action={action} className="plate-field flex flex-col gap-5 p-6 md:p-8">
          <div className="flex flex-col gap-2">
            <Label htmlFor="track-order" className={fieldLabel}>
              {trackOrderPage.orderIdLabel}
            </Label>
            <Input
              id="track-order"
              name="orderid"
              required
              maxLength={40}
              placeholder={trackOrderPage.orderIdPlaceholder}
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="track-email" className={fieldLabel}>
              {trackOrderPage.emailLabel}
            </Label>
            <Input
              id="track-email"
              name="order_email"
              type="email"
              required
              maxLength={200}
              autoComplete="email"
              placeholder={trackOrderPage.emailPlaceholder}
            />
          </div>

          <div className="flex flex-col gap-3">
            <Button type="submit" disabled={pending} className="h-10 w-full sm:w-auto">
              {pending ? accountCopy.working : trackOrderPage.submit}
            </Button>
            {state.status === "error" ? (
              <p role="alert" className="text-[14px] leading-relaxed text-error">
                {state.message}{" "}
                <Link
                  href="/contact"
                  className="text-green underline decoration-hairline underline-offset-4 hover:text-green-deep"
                >
                  {contactInfo.cta}
                </Link>
              </p>
            ) : null}
          </div>
        </form>
      </div>

      {state.status === "found" ? (
        <section aria-live="polite" className="plate">
          <div className="plate-field flex flex-col gap-6 p-6 md:p-8">
            <h2 className="text-[1.4rem]">
              {trackOrderPage.resultHeading(state.order.orderNumber)}
            </h2>

            <dl className="grid gap-5 sm:grid-cols-2">
              <div>
                <dt className={fieldLabel}>{trackOrderPage.statusLabel}</dt>
                <dd className="mt-1 text-[15px] font-medium text-ink">
                  {trackOrderPage.statuses[state.order.status] ?? state.order.status}
                </dd>
              </div>
              <div>
                <dt className={fieldLabel}>{trackOrderPage.paymentLabel}</dt>
                <dd className="mt-1 text-[15px] text-ink">
                  {trackOrderPage.payments[state.order.paymentStatus] ??
                    state.order.paymentStatus}
                </dd>
              </div>
              <div>
                <dt className={fieldLabel}>{trackOrderPage.placedLabel}</dt>
                <dd className="mt-1 text-[15px] text-ink">
                  {DATE.format(state.order.placedAt)}
                </dd>
              </div>
              <div>
                <dt className={fieldLabel}>{trackOrderPage.totalLabel}</dt>
                <dd className="data-num mt-1 text-[15px] text-ink">
                  {formatMinor(state.order.totalMinor, state.order.currencyMinorUnit)}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className={fieldLabel}>{trackOrderPage.shipToLabel}</dt>
                <dd className="mt-1 text-[15px] text-ink">{state.order.shipTo}</dd>
              </div>
            </dl>

            <div>
              <p className={fieldLabel}>{trackOrderPage.itemsLabel}</p>
              <ul className="mt-2 divide-y divide-hairline border-y border-hairline">
                {state.order.items.map((item, i) => (
                  <li
                    key={`${item.name}-${item.dose}-${i}`}
                    className="flex items-baseline justify-between gap-4 py-2.5 text-[14px]"
                  >
                    <span className="text-ink">
                      {item.name}
                      {item.dose ? (
                        <span className="text-ink-muted"> · {item.dose}</span>
                      ) : null}
                    </span>
                    <span className="data-num text-ink-muted">× {item.qty}</span>
                  </li>
                ))}
              </ul>
            </div>

            <p className="text-[13px] leading-relaxed text-ink-muted">
              {trackOrderPage.help}{" "}
              <Link
                href="/contact"
                className="text-green underline decoration-hairline underline-offset-4 hover:text-green-deep"
              >
                {contactInfo.cta}
              </Link>
            </p>
          </div>
        </section>
      ) : null}
    </div>
  );
}

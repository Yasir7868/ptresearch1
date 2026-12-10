"use client";

/**
 * LuqraPayment — the inline card fields on /checkout. Luqra is the site's
 * card processor.
 *
 * Card number, expiry and security code are three IFRAMES served by Luqra's
 * gateway (Collect.js, "inline" variant). They look like this site's inputs
 * but this site's DOM never holds what is typed into them. Pressing Pay asks
 * Collect.js to exchange the three fields for a one-time token, and only that
 * token goes to our server (app/api/payment/luqra/charge).
 *
 * WHAT THIS SENDS. Buyer details and product REFERENCES, no prices
 * (checkout-payload.ts), plus the token and the total the customer
 * is looking at. The server re-prices, writes the order, and charges the
 * order's total. If that total is not the one shown here, the server charges
 * NOTHING and returns its figure: `onRepriced` shows it, the Pay button takes
 * the new amount, and the customer decides again.
 *
 * A token is single-use, so every press of Pay mints a fresh one — which is
 * also what makes "declined, try another card" work without remounting.
 *
 * APPLE PAY (optional, the `applePay` prop). Collect.js draws the button into
 * `#luqra-applepay` — only on a device and browser that can use it — and hands
 * back the same kind of one-time token as the card fields, so the charge path
 * is identical. The Apple Pay sheet shows the amount Collect.js was configured
 * with, so Collect.js is reconfigured whenever the amount due changes; the
 * sheet can never show one figure while the server charges another.
 *
 * The parent keys this component on the checkout id, so a changed cart starts
 * the card step from scratch (new fields, no carried-over order key).
 */

import { useEffect, useRef, useState } from "react";
import type {
  CheckoutBuyerPayload,
  SubmittedLinePayload,
} from "@/components/checkout/checkout-payload";
import { track } from "@/lib/analytics";
import { checkoutPayment, redesignChrome } from "@/content/site-copy";
import { brandConfig } from "@/content/brand-config";
import { CardLogos } from "@/components/chrome/CardLogos";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatMinor } from "@/components/checkout/money";
import { cn } from "@/lib/utils";

const CHARGE_ENDPOINT = "/api/payment/luqra/charge";

/** How long Collect.js gets to issue a token before we call the fields incomplete. */
const TOKEN_TIMEOUT_MS = 6000;

/**
 * How long the fields get to appear. Collect.js reports nothing when the
 * gateway refuses the tokenization key (wrong key, wrong account), so without
 * this the customer would look at a loading state forever.
 */
const FIELDS_TIMEOUT_MS = 15000;

type CardField = "ccnumber" | "ccexp" | "cvv";
const CARD_FIELDS: CardField[] = ["ccnumber", "ccexp", "cvv"];

/** The slice of Collect.js this component uses. */
interface CollectJs {
  configure(options: Record<string, unknown>): void;
  startPaymentRequest(): void;
}

declare global {
  interface Window {
    CollectJS?: CollectJs;
  }
}

interface ChargeResponse {
  ok?: boolean;
  session_id?: string;
  order_key?: string;
  order_number?: string;
  totals?: { total: number };
  repriced?: boolean;
  uncertain?: boolean;
  error?: string;
}

/**
 * Load Collect.js once per page. The script reads its key from its own tag,
 * so the tag is built by hand rather than with next/script. A failed load
 * clears itself so "Try again" really does try again.
 */
let collectJsLoading: Promise<void> | null = null;

function loadCollectJs(scriptUrl: string, tokenizationKey: string): Promise<void> {
  if (window.CollectJS) return Promise.resolve();
  if (collectJsLoading) return collectJsLoading;

  collectJsLoading = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => {
      script.remove();
      collectJsLoading = null;
      reject(new Error("Collect.js did not load"));
    };
    script.src = scriptUrl;
    script.async = true;
    script.dataset.tokenizationKey = tokenizationKey;
    script.onload = () => (window.CollectJS ? resolve() : fail());
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return collectJsLoading;
}

export function LuqraPayment({
  tokenizationKey,
  scriptUrl,
  checkoutId,
  buyer,
  lines,
  coupons,
  expectedTotalMinor,
  currencyMinorUnit,
  applePay = false,
  onPaid,
  onRepriced,
}: {
  /** Luqra's PUBLIC tokenization key. Not a secret. */
  tokenizationKey: string;
  scriptUrl: string;
  /** Offer Apple Pay above the card fields (LUQRA_APPLE_PAY). */
  applePay?: boolean;
  /** Stable per cart state — see checkout-payload.ts `cartFingerprint`. */
  checkoutId: string;
  buyer: CheckoutBuyerPayload;
  lines: SubmittedLinePayload[];
  coupons: string[];
  /** The cart total in minor units, as the browser computed it. */
  expectedTotalMinor: number;
  currencyMinorUnit: number;
  /** Payment approved. Carries the transaction handle and the order handle. */
  onPaid: (result: { sessionId: string; orderKey: string; orderNumber: string }) => void;
  /** The server priced the order differently from the cart. */
  onRepriced?: (serverTotalMinor: number) => void;
}) {
  const copy = checkoutPayment.card;

  const [fieldsReady, setFieldsReady] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  /** Set once the outcome of a charge is unknown: paying again could charge twice. */
  const [blocked, setBlocked] = useState(false);
  const [invalid, setInvalid] = useState<Record<CardField, boolean>>({
    ccnumber: false,
    ccexp: false,
    cvv: false,
  });
  /** The server's total, once it has told us one that differs from the cart's. */
  const [serverTotal, setServerTotal] = useState<number | null>(null);
  const totalMinor = serverTotal ?? expectedTotalMinor;

  const orderKeyRef = useRef<string | null>(null);
  const blockedRef = useRef(false);
  const invalidRef = useRef(invalid);
  // Collect.js holds on to the callbacks it was configured with, so they read
  // the current payload through a ref rather than closing over a stale one.
  const latest = useRef({ checkoutId, buyer, lines, coupons, totalMinor, onPaid, onRepriced });
  useEffect(() => {
    latest.current = { checkoutId, buyer, lines, coupons, totalMinor, onPaid, onRepriced };
  });

  useEffect(() => {
    let cancelled = false;

    /** Collect.js issued a token: send it, with the order, to be charged. */
    const charge = async (token: string) => {
      const now = latest.current;
      let res: Response;
      let data: ChargeResponse;
      try {
        res = await fetch(CHARGE_ENDPOINT, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            checkout_id: now.checkoutId,
            // Resume rather than duplicate if this checkout already has an order.
            ...(orderKeyRef.current ? { order_key: orderKeyRef.current } : {}),
            buyer: now.buyer,
            lines: now.lines,
            coupons: now.coupons,
            payment_token: token,
            expected_total_minor: now.totalMinor,
          }),
        });
        data = (await res.json().catch(() => ({}))) as ChargeResponse;
      } catch {
        // The request left the browser and no answer came back. The card may
        // have been charged, so this is not an invitation to try again.
        if (cancelled) return;
        setError(copy.uncertain);
        blockedRef.current = true;
        setBlocked(true);
        setSubmitting(false);
        return;
      }
      if (cancelled) return;

      if (data.order_key) orderKeyRef.current = data.order_key;

      if (res.ok && data.ok && data.session_id && data.order_key && data.order_number) {
        // Stay in the submitting state: the parent is navigating away.
        latest.current.onPaid({
          sessionId: data.session_id,
          orderKey: data.order_key,
          orderNumber: data.order_number,
        });
        return;
      }

      if (res.status === 409 && data.repriced && data.totals) {
        // Nothing was charged. Show the server's figure and let them decide.
        setServerTotal(data.totals.total);
        latest.current.onRepriced?.(data.totals.total);
        setSubmitting(false);
        return;
      }

      if (data.uncertain) {
        blockedRef.current = true;
        setBlocked(true);
      }
      setError(data.error || copy.failed);
      setSubmitting(false);
    };

    const { palette } = brandConfig;

    let fieldsShown = false;
    const fieldsTimer = window.setTimeout(() => {
      if (cancelled || fieldsShown) return;
      console.error(
        "[payment] Luqra card fields did not load. Check LUQRA_TOKENIZATION_KEY is a public key with Tokenization permission for this gateway."
      );
      setLoadFailed(true);
    }, FIELDS_TIMEOUT_MS);

    void loadCollectJs(scriptUrl, tokenizationKey)
      .then(() => {
        if (cancelled || !window.CollectJS) return;
        // (Re)configuring rebuilds the fields empty, so nothing is invalid yet.
        invalidRef.current = { ccnumber: false, ccexp: false, cvv: false };
        setInvalid(invalidRef.current);
        const minorUnit = currencyMinorUnit;
        window.CollectJS.configure({
          variant: "inline",
          paymentType: "cc",
          ...(applePay
            ? {
                // Apple Pay needs to know what it is authorizing.
                price: (latest.current.totalMinor / 10 ** minorUnit).toFixed(minorUnit),
                currency: "USD",
                country: "US",
              }
            : {}),
          // Style the inputs explicitly; do not copy styles from this page.
          styleSniffer: "false",
          customCss: {
            "background-color": "transparent",
            border: "0",
            "box-shadow": "none",
            color: palette.ink,
            "font-size": "16px",
            height: "40px",
            outline: "none",
            padding: "0",
          },
          placeholderCss: { color: "#8A93A1" },
          invalidCss: { color: "#B42318" },
          fields: {
            ccnumber: {
              selector: "#luqra-ccnumber",
              title: copy.numberLabel,
              placeholder: copy.numberPlaceholder,
            },
            ccexp: {
              selector: "#luqra-ccexp",
              title: copy.expiryLabel,
              placeholder: copy.expiryPlaceholder,
            },
            cvv: {
              display: "show",
              selector: "#luqra-cvv",
              title: copy.cvvLabel,
              placeholder: copy.cvvPlaceholder,
            },
            ...(applePay
              ? {
                  applePay: {
                    selector: "#luqra-applepay",
                    // Shown on the sheet as "Pay <label>".
                    totalLabel: brandConfig.name,
                    type: "buy",
                    style: {
                      "button-style": "black",
                      height: "44px",
                      "border-radius": "8px",
                    },
                  },
                }
              : {}),
          },
          fieldsAvailableCallback: () => {
            fieldsShown = true;
            window.clearTimeout(fieldsTimer);
            if (cancelled) return;
            setFieldsReady(true);
            track("payment_surface_ready", { checkout_id: latest.current.checkoutId });
          },
          validationCallback: (field: string, valid: boolean) => {
            if (cancelled || !CARD_FIELDS.includes(field as CardField)) return;
            invalidRef.current = { ...invalidRef.current, [field]: !valid };
            setInvalid(invalidRef.current);
          },
          timeoutDuration: TOKEN_TIMEOUT_MS,
          timeoutCallback: () => {
            // No token: a field is empty or invalid. Nothing was sent anywhere.
            if (cancelled) return;
            setError(copy.incomplete);
            setSubmitting(false);
          },
          callback: (response: { token?: string; tokenType?: string }) => {
            if (cancelled) return;
            if (response?.tokenType === "applePay") {
              // The sheet was approved without our Pay button being pressed.
              if (blockedRef.current || !response.token) return;
              setError("");
              setSubmitting(true);
              void charge(response.token);
              return;
            }
            if (!response?.token) {
              setError(copy.incomplete);
              setSubmitting(false);
              return;
            }
            void charge(response.token);
          },
        });
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      });

    return () => {
      cancelled = true;
      window.clearTimeout(fieldsTimer);
    };
    // The payload is read through `latest`; reconfiguring Collect.js on every
    // parent render would wipe what the customer has typed. `loadAttempt`
    // re-runs it deliberately, and so does a changed amount when Apple Pay is
    // on, because its sheet shows the amount it was configured with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scriptUrl, tokenizationKey, loadAttempt, applePay, applePay ? totalMinor : 0]);

  const pay = () => {
    if (submitting || blocked || !fieldsReady || !window.CollectJS) return;
    if (CARD_FIELDS.some((f) => invalidRef.current[f])) {
      setError(copy.incomplete);
      return;
    }
    setError("");
    setSubmitting(true);
    window.CollectJS.startPaymentRequest();
  };

  if (loadFailed) {
    return (
      <div role="alert" className="rounded-xl border border-error/30 bg-error/5 p-5">
        <p className="text-[15px] font-medium text-error">{copy.loadFailed}</p>
        <button
          type="button"
          onClick={() => {
            setLoadFailed(false);
            setFieldsReady(false);
            setLoadAttempt((n) => n + 1);
          }}
          className="mt-3 cursor-pointer text-[14px] font-medium text-green underline underline-offset-2"
        >
          Try again
        </button>
      </div>
    );
  }

  const fieldBox = (field: CardField) =>
    cn(
      // The gateway's iframe sits inside; this box is the visible input.
      "h-11 overflow-hidden rounded-lg border bg-surface px-3 transition-colors [&_iframe]:block [&_iframe]:h-10 [&_iframe]:w-full",
      invalid[field] ? "border-error" : "border-input focus-within:border-ring"
    );

  return (
    <div className="flex flex-col gap-5">
      {!fieldsReady && (
        <div aria-busy="true" className="flex flex-col gap-3">
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
        </div>
      )}

      {/* Collect.js draws the Apple Pay button here, and only where the
          device supports it; with nothing drawn the box takes no space. */}
      {applePay ? (
        <div
          id="luqra-applepay"
          aria-disabled={submitting || blocked}
          className={cn(
            "empty:hidden [&>*]:w-full",
            (submitting || blocked) && "pointer-events-none opacity-60"
          )}
        />
      ) : null}

      {/* Kept in the DOM while loading: Collect.js mounts into these by id. */}
      <div className={cn("grid gap-5 sm:grid-cols-2", !fieldsReady && "sr-only")}>
        <div className="flex flex-col gap-2 sm:col-span-2">
          <span className="text-[14px] font-medium text-ink">{copy.numberLabel}</span>
          <div id="luqra-ccnumber" className={fieldBox("ccnumber")} />
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-[14px] font-medium text-ink">{copy.expiryLabel}</span>
          <div id="luqra-ccexp" className={fieldBox("ccexp")} />
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-[14px] font-medium text-ink">{copy.cvvLabel}</span>
          <div id="luqra-cvv" className={fieldBox("cvv")} />
        </div>
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-xl border border-error/30 bg-error/5 px-4 py-3 text-[14px] leading-relaxed text-error"
        >
          {error}
        </p>
      ) : null}

      <div>
        <Button
          type="button"
          onClick={pay}
          disabled={!fieldsReady || submitting || blocked}
          aria-busy={submitting}
          className="h-11 w-full text-sm sm:w-auto sm:px-10"
        >
          {submitting
            ? copy.processing
            : copy.pay(formatMinor(totalMinor, currencyMinorUnit))}
        </Button>
      </div>

      <div>
        <p className="micro-label">{copy.secureNote}</p>
        <CardLogos label={redesignChrome.footer.cardsLabel} className="mt-3" />
      </div>
    </div>
  );
}

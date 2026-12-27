/**
 * lib/meta/browser.ts — the browser half of the Meta Pixel integration.
 *
 * Turns the site's own analytics events (lib/analytics.ts) into Meta standard
 * events. It only does anything when the pixel is on the page — i.e. when
 * components/analytics/MetaPixel.tsx rendered its script because
 * META_PIXEL_ID is set. Otherwise every call here is a no-op.
 *
 * Each event goes out twice with ONE shared id: through the pixel in the
 * browser, and through POST /api/meta/event, which relays it to Meta's
 * Conversions API from the server. Meta counts the pair once. Purchase is the
 * exception: the server sends it itself when the card is approved
 * (app/api/payment/luqra/charge), so the browser only sends the pixel half.
 *
 * Product NAMES are never sent — only SKUs, quantities and amounts.
 */

type Props = Record<string, unknown>;

interface MetaEvent {
  name: string;
  data: Props;
  /** Fixed id, when the server sends its half on its own. */
  eventId?: string;
  /** False when the server already reports this event itself. */
  relay: boolean;
}

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
  }
}

const CURRENCY = "USD";
const RELAY_PATH = "/api/meta/event";

const num = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;
const str = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;
const major = (minor: number | undefined): number | undefined =>
  minor === undefined ? undefined : Math.round(minor) / 100;

/** Drop undefined so the payload carries only what we know. */
function compact(data: Props): Props {
  return Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined));
}

/** The site's event -> Meta's standard event, or null when Meta has no use for it. */
function toMetaEvent(event: string, props: Props): MetaEvent | null {
  switch (event) {
    case "product_viewed": {
      const sku = str(props.sku);
      if (!sku) return null;
      return {
        name: "ViewContent",
        data: { content_type: "product", content_ids: [sku] },
        relay: true,
      };
    }
    case "add_to_cart": {
      const sku = str(props.sku);
      if (!sku) return null;
      const qty = num(props.qty) ?? 1;
      const price = major(num(props.price_cents));
      return {
        name: "AddToCart",
        data: compact({
          content_type: "product",
          content_ids: [sku],
          contents: [compact({ id: sku, quantity: qty, item_price: price })],
          value: price === undefined ? undefined : Math.round(price * qty * 100) / 100,
          currency: price === undefined ? undefined : CURRENCY,
        }),
        relay: true,
      };
    }
    case "checkout_initiated":
      return {
        name: "InitiateCheckout",
        data: compact({
          num_items: num(props.item_count),
          value: major(num(props.total_minor)),
          currency: CURRENCY,
        }),
        relay: true,
      };
    case "checkout_payment_step":
      return {
        name: "AddPaymentInfo",
        data: compact({
          num_items: num(props.item_count),
          value: major(num(props.total_minor)),
          currency: CURRENCY,
        }),
        relay: true,
      };
    case "purchase_completed": {
      const orderNumber = str(props.order_number);
      if (!orderNumber) return null;
      return {
        name: "Purchase",
        data: compact({
          order_id: orderNumber,
          num_items: num(props.item_count),
          value: major(num(props.total_minor)),
          currency: CURRENCY,
        }),
        // Must match purchaseEventId() in lib/meta/capi.ts.
        eventId: `purchase-${orderNumber}`,
        relay: false,
      };
    }
    default:
      return null;
  }
}

function newEventId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
}

/** Hand the event to the server, which forwards it to the Conversions API. */
function relay(name: string, eventId: string, data: Props): void {
  try {
    void fetch(RELAY_PATH, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        event_id: eventId,
        url: window.location.href,
        data,
      }),
      keepalive: true,
      credentials: "same-origin",
    }).catch(() => {});
  } catch {
    // Tracking never breaks the page.
  }
}

/** Forward one of the site's analytics events to Meta. Safe to call anywhere. */
export function forwardToMeta(event: string, props: Props = {}): void {
  if (typeof window === "undefined" || typeof window.fbq !== "function") return;
  const mapped = toMetaEvent(event, props);
  if (!mapped) return;

  const eventId = mapped.eventId ?? newEventId();
  try {
    window.fbq("track", mapped.name, mapped.data, { eventID: eventId });
  } catch {
    // A blocked or broken pixel script must not surface to the customer.
  }
  if (mapped.relay) relay(mapped.name, eventId, mapped.data);
}

/** A client-side route change: the pixel only sees the first page load itself. */
export function metaPageView(): void {
  if (typeof window === "undefined" || typeof window.fbq !== "function") return;
  try {
    window.fbq("track", "PageView");
  } catch {
    // As above.
  }
}

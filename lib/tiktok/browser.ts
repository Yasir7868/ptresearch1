/**
 * lib/tiktok/browser.ts — the browser half of the TikTok integration.
 *
 * Turns the site's own analytics events (lib/analytics.ts) into TikTok
 * standard events. A no-op unless components/analytics/TikTokPixel.tsx put the
 * pixel on the page, i.e. unless TIKTOK_PIXEL_ID is set.
 *
 * Each event goes out twice with ONE shared id: through the pixel, and through
 * POST /api/tiktok/event, which relays it to TikTok's Events API. TikTok
 * counts the pair once. Purchase is the exception: the server sends its half
 * itself when the card is approved, so the browser only sends the pixel half.
 *
 * Product NAMES are never sent — only SKUs, quantities and amounts.
 */

type Props = Record<string, unknown>;

interface TikTokEvent {
  name: string;
  data: Props;
  /** Fixed id, when the server sends its half on its own. */
  eventId?: string;
  /** False when the server already reports this event itself. */
  relay: boolean;
}

interface TikTokQueue {
  track?: (name: string, data?: Props, options?: { event_id: string }) => void;
}

declare global {
  interface Window {
    ttq?: TikTokQueue;
  }
}

const CURRENCY = "USD";
const RELAY_PATH = "/api/tiktok/event";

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

function content(sku: string, qty?: number, priceMinor?: number): Props {
  return compact({
    content_id: sku,
    content_type: "product",
    quantity: qty,
    price: major(priceMinor),
  });
}

/** The cart lines a checkout event carries as `items`, SKUs only. */
function cartData(props: Props): Props {
  const lines = Array.isArray(props.items) ? (props.items as Props[]) : [];
  const contents = lines.flatMap((line) => {
    const sku = str(line.sku);
    return sku ? [content(sku, num(line.qty), num(line.price_cents))] : [];
  });
  return compact({
    content_type: "product",
    contents: contents.length > 0 ? contents : undefined,
    value: major(num(props.total_minor)),
    currency: CURRENCY,
  });
}

/** The site's event -> TikTok's standard event, or null when it has none. */
function toTikTokEvent(event: string, props: Props): TikTokEvent | null {
  switch (event) {
    case "product_viewed": {
      const sku = str(props.sku);
      if (!sku) return null;
      return {
        name: "ViewContent",
        data: { content_type: "product", contents: [content(sku)] },
        relay: true,
      };
    }
    case "add_to_cart": {
      const sku = str(props.sku);
      if (!sku) return null;
      const qty = num(props.qty) ?? 1;
      const priceMinor = num(props.price_cents);
      return {
        name: "AddToCart",
        data: compact({
          content_type: "product",
          contents: [content(sku, qty, priceMinor)],
          value: priceMinor === undefined ? undefined : major(priceMinor * qty),
          currency: priceMinor === undefined ? undefined : CURRENCY,
        }),
        relay: true,
      };
    }
    case "checkout_initiated":
      return { name: "InitiateCheckout", data: cartData(props), relay: true };
    case "checkout_payment_step":
      return { name: "AddPaymentInfo", data: cartData(props), relay: true };
    case "purchase_completed": {
      const orderNumber = str(props.order_number);
      if (!orderNumber) return null;
      return {
        name: "Purchase",
        data: { ...cartData(props), order_id: orderNumber },
        // Must match the id in sendTikTokPurchase(), lib/tiktok/events-api.ts.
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

/** Hand the event to the server, which forwards it to the Events API. */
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

/** Forward one of the site's analytics events to TikTok. Safe to call anywhere. */
export function forwardToTikTok(event: string, props: Props = {}): void {
  if (typeof window === "undefined" || typeof window.ttq?.track !== "function") return;
  const mapped = toTikTokEvent(event, props);
  if (!mapped) return;

  const eventId = mapped.eventId ?? newEventId();
  try {
    window.ttq.track(mapped.name, mapped.data, { event_id: eventId });
  } catch {
    // A blocked or broken pixel script must not surface to the customer.
  }
  if (mapped.relay) relay(mapped.name, eventId, mapped.data);
}

/**
 * POST /api/tiktok/event — the server half of a browser event.
 *
 * The storefront sends each TikTok event twice with one shared id: through the
 * pixel, and here. This route forwards it to TikTok's Events API with what
 * only the server can add reliably (IP, user agent, TikTok's cookies, and the
 * signed-in customer's hashed email). TikTok counts the pair once.
 *
 * It is an open endpoint, so it is deliberately narrow (as /api/meta/event):
 *   - same-origin requests only;
 *   - a fixed list of event names — never Purchase, which the charge route
 *     sends itself from the paid order;
 *   - only known, bounded fields are passed on; anything else is dropped.
 *
 * Always answers 204: the browser has nothing to do with the result.
 */

import { z } from "zod";
import { readCustomerSession } from "@/lib/customers/session";
import { tiktokEventsApiConfigured } from "@/lib/tiktok/config";
import {
  sendTikTokEvents,
  tiktokContextFromRequest,
  ttclidFromUrl,
} from "@/lib/tiktok/events-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const money = z.number().finite().min(0).max(1_000_000);

const BodySchema = z.object({
  name: z.enum(["ViewContent", "AddToCart", "InitiateCheckout", "AddPaymentInfo"]),
  event_id: z.string().trim().min(8).max(80).regex(/^[\w.-]+$/),
  // A landing URL carries a long ttclid, so this is roomier than Meta's.
  url: z.string().trim().max(4000).optional(),
  data: z
    .object({
      content_type: z.literal("product").optional(),
      contents: z
        .array(
          z.object({
            content_id: z.string().trim().min(1).max(80),
            content_type: z.literal("product").optional(),
            quantity: z.number().int().min(1).max(10_000).optional(),
            price: money.optional(),
          })
        )
        .max(50)
        .optional(),
      value: money.optional(),
      currency: z.literal("USD").optional(),
    })
    .default({}),
});

const done = () => new Response(null, { status: 204 });

/** True when the request came from a page on this site. */
function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (!tiktokEventsApiConfigured() || !sameOrigin(request)) return done();

  let parsed;
  try {
    parsed = BodySchema.safeParse(await request.json());
  } catch {
    return done();
  }
  if (!parsed.success) return done();

  const context = tiktokContextFromRequest(request);
  // The page the event happened on, when it is one of ours.
  const origin = request.headers.get("origin")!;
  const url = parsed.data.url;
  const pageUrl = url && url.startsWith(`${origin}/`) ? url.split("#")[0] : context.pageUrl;

  const customer = await readCustomerSession();

  await sendTikTokEvents([
    {
      name: parsed.data.name,
      eventId: parsed.data.event_id,
      properties: parsed.data.data,
      person: customer ? { email: customer.email, externalId: customer.id } : undefined,
      context: { ...context, pageUrl, ttclid: ttclidFromUrl(pageUrl) ?? context.ttclid },
    },
  ]);
  return done();
}

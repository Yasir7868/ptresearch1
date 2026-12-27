/**
 * POST /api/meta/event — the server half of a browser event.
 *
 * The storefront sends each Meta event twice with one shared id: through the
 * pixel, and here. This route forwards it to Meta's Conversions API with what
 * only the server can add reliably (IP, user agent, Meta's cookies, and the
 * signed-in customer's hashed email). Meta counts the pair once.
 *
 * It is an open endpoint, so it is deliberately narrow:
 *   - same-origin requests only;
 *   - a fixed list of event names — never Purchase, which the charge route
 *     sends itself from the paid order;
 *   - only known, bounded fields are passed on; anything else is dropped.
 *
 * Always answers 204: the browser has nothing to do with the result.
 */

import { z } from "zod";
import { readCustomerSession } from "@/lib/customers/session";
import { metaCapiConfigured } from "@/lib/meta/config";
import { metaContextFromRequest, sendMetaEvents } from "@/lib/meta/capi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const money = z.number().finite().min(0).max(1_000_000);
const sku = z.string().trim().min(1).max(80);

const BodySchema = z.object({
  name: z.enum(["ViewContent", "AddToCart", "InitiateCheckout", "AddPaymentInfo"]),
  event_id: z.string().trim().min(8).max(80).regex(/^[\w.-]+$/),
  url: z.string().trim().max(1000).optional(),
  data: z
    .object({
      content_type: z.literal("product").optional(),
      content_ids: z.array(sku).max(50).optional(),
      contents: z
        .array(
          z.object({
            id: sku,
            quantity: z.number().int().min(1).max(10_000).optional(),
            item_price: money.optional(),
          })
        )
        .max(50)
        .optional(),
      value: money.optional(),
      currency: z.literal("USD").optional(),
      num_items: z.number().int().min(0).max(100_000).optional(),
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
  if (!metaCapiConfigured() || !sameOrigin(request)) return done();

  let parsed;
  try {
    parsed = BodySchema.safeParse(await request.json());
  } catch {
    return done();
  }
  if (!parsed.success) return done();

  const context = metaContextFromRequest(request);
  // The page the event happened on, when it is one of ours.
  const origin = request.headers.get("origin")!;
  const url = parsed.data.url;
  const sourceUrl = url && url.startsWith(`${origin}/`) ? url.split("#")[0] : context.sourceUrl;

  const customer = await readCustomerSession();

  await sendMetaEvents([
    {
      name: parsed.data.name,
      eventId: parsed.data.event_id,
      customData: parsed.data.data,
      person: customer ? { email: customer.email, externalId: customer.id } : undefined,
      context: { ...context, sourceUrl },
    },
  ]);
  return done();
}

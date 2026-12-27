/**
 * lib/meta/config.ts — SERVER-ONLY. Meta (Facebook) Pixel + Conversions API
 * settings, read from the environment.
 *
 *   META_PIXEL_ID            the Pixel / dataset id. Public by nature (it is in
 *                            the page source); turns the browser pixel on.
 *   META_CAPI_ACCESS_TOKEN   Conversions API token. PRIVATE — never prefix it
 *                            with NEXT_PUBLIC_ and never log it. With the pixel
 *                            id, turns the server events on.
 *   META_TEST_EVENT_CODE     optional. While set, server events show under
 *                            Events Manager → Test events and are NOT counted.
 *                            Remove it to go live.
 *   META_GRAPH_VERSION       optional Graph API version override.
 *
 * Nothing is sent anywhere unless these are set: an unconfigured deployment
 * renders no pixel and makes no request to Meta.
 */

import "server-only";

const DEFAULT_GRAPH_VERSION = "v24.0";

function clean(value: string | undefined): string {
  return (value ?? "").trim();
}

/** The pixel id, or null when the pixel is off. Digits only, by definition. */
export function metaPixelId(): string | null {
  const id = clean(process.env.META_PIXEL_ID);
  return /^\d{5,20}$/.test(id) ? id : null;
}

/** True when server events can be sent (pixel id + access token). */
export function metaCapiConfigured(): boolean {
  return metaPixelId() !== null && clean(process.env.META_CAPI_ACCESS_TOKEN).length > 0;
}

export function metaCapiAccessToken(): string {
  return clean(process.env.META_CAPI_ACCESS_TOKEN);
}

export function metaTestEventCode(): string | null {
  return clean(process.env.META_TEST_EVENT_CODE) || null;
}

export function metaGraphVersion(): string {
  const version = clean(process.env.META_GRAPH_VERSION);
  return /^v\d{1,3}\.\d$/.test(version) ? version : DEFAULT_GRAPH_VERSION;
}

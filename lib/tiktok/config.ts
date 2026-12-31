/**
 * lib/tiktok/config.ts — SERVER-ONLY. TikTok Pixel + Events API settings, read
 * from the environment.
 *
 *   TIKTOK_PIXEL_ID          the pixel id. Public by nature (it is in the page
 *                            source); turns the browser pixel on.
 *   TIKTOK_ACCESS_TOKEN      Events API token. PRIVATE — never prefix it with
 *                            NEXT_PUBLIC_ and never log it. With the pixel id,
 *                            turns the server events on.
 *   TIKTOK_TEST_EVENT_CODE   optional. While set, server events show under
 *                            Events Manager → Test events. Remove it to go live.
 *
 * Nothing is sent anywhere unless these are set: an unconfigured deployment
 * renders no pixel and makes no request to TikTok.
 */

import "server-only";

function clean(value: string | undefined): string {
  return (value ?? "").trim();
}

/** The pixel id, or null when the pixel is off. Letters and digits only. */
export function tiktokPixelId(): string | null {
  const id = clean(process.env.TIKTOK_PIXEL_ID);
  return /^[A-Z0-9]{10,40}$/.test(id) ? id : null;
}

/** True when server events can be sent (pixel id + access token). */
export function tiktokEventsApiConfigured(): boolean {
  return tiktokPixelId() !== null && tiktokAccessToken().length > 0;
}

export function tiktokAccessToken(): string {
  return clean(process.env.TIKTOK_ACCESS_TOKEN);
}

export function tiktokTestEventCode(): string | null {
  return clean(process.env.TIKTOK_TEST_EVENT_CODE) || null;
}

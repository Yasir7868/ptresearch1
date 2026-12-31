/**
 * TikTokPixel — puts the TikTok Pixel on every storefront page.
 *
 * Server component. Renders nothing unless TIKTOK_PIXEL_ID is set. Mounted in
 * StoreShell, which the admin panel does not use: staff pages are never
 * tracked.
 *
 * The script is TikTok's own base code, inline so `window.ttq` exists before
 * any component's effects run. Two differences from Meta's:
 *
 *   - There is no page-view component. TikTok's script watches the browser
 *     history and reports client-side route changes itself; sending our own
 *     would count each page twice.
 *   - `autoConfig` / `autoConfigListener` are OFF. Left on, the pixel reads
 *     page metadata (JSON-LD, Open Graph) and sends it along; here only the
 *     events we choose (lib/tiktok/browser.ts) are sent, with no product names.
 */

import { tiktokPixelId } from "@/lib/tiktok/config";

export function TikTokPixel() {
  const pixelId = tiktokPixelId();
  if (!pixelId) return null;

  // pixelId is letters and digits only (validated in lib/tiktok/config.ts).
  const script = `!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie","holdConsent","revokeConsent","grantConsent"],ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e},ttq.load=function(e,n){var r="https://analytics.tiktok.com/i18n/pixel/events.js",o=n&&n.partner;ttq._i=ttq._i||{},ttq._i[e]=[],ttq._i[e]._u=r,ttq._t=ttq._t||{},ttq._t[e]=+new Date,ttq._o=ttq._o||{},ttq._o[e]=n||{};n=document.createElement("script");n.type="text/javascript",n.async=!0,n.src=r+"?sdkid="+e+"&lib="+t;e=document.getElementsByTagName("script")[0];e.parentNode.insertBefore(n,e)};ttq.load('${pixelId}',{autoConfig:false,autoConfigListener:false});ttq.page()}(window,document,'ttq');`;

  return <script id="tiktok-pixel" dangerouslySetInnerHTML={{ __html: script }} />;
}

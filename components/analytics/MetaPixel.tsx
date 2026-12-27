/**
 * MetaPixel — puts the Meta (Facebook) Pixel on every storefront page.
 *
 * Server component. Renders nothing unless META_PIXEL_ID is set, so a
 * deployment without it sends nothing to Meta. It is mounted in StoreShell,
 * which the admin panel does not use: staff pages are never tracked.
 *
 * The script is inline so `window.fbq` exists before any component's effects
 * run — the first product view on a page load is then never lost to timing.
 *
 * `autoConfig` is OFF. Left on, the pixel reads page metadata and button
 * text on its own and sends them along; here only the events we choose
 * (lib/meta/browser.ts) are sent, with SKUs and amounts and no product names.
 */

import { metaPixelId } from "@/lib/meta/config";
import { MetaPageViews } from "./MetaPageViews";

export function MetaPixel() {
  const pixelId = metaPixelId();
  if (!pixelId) return null;

  // pixelId is digits only (validated in lib/meta/config.ts).
  const script = `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('set','autoConfig',false,'${pixelId}');fbq('init','${pixelId}');fbq('track','PageView');`;

  return (
    <>
      <script id="meta-pixel" dangerouslySetInnerHTML={{ __html: script }} />
      <MetaPageViews />
    </>
  );
}

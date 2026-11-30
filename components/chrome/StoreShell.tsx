/**
 * StoreShell — the storefront chrome every shop page sits in: the duotone
 * filter, cart context, age gate, announcement bar, header and footer.
 *
 * It lives here (not in the root layout) so the admin panel under /admin
 * renders without the shop's chrome. Used by app/(store)/layout.tsx and by
 * app/not-found.tsx, which renders outside the (store) group.
 */

import type { ReactNode } from "react";
import { CartProvider } from "@/lib/cart";
import { getCatalog } from "@/lib/woo/catalog";
import { resolveGifts, type ResolvedGift } from "@/lib/gifts";
import { AnnouncementBar } from "@/components/chrome/AnnouncementBar";
import { Header } from "@/components/chrome/Header";
import { Footer } from "@/components/chrome/Footer";
import { AgeGate } from "@/components/chrome/AgeGate";
import { SavingsBar } from "@/components/cart/SavingsBar";
import { DuotoneDefs } from "@/components/plate/DuotoneDefs";

/**
 * The free-gift rules joined to the catalog, for the cart to name and picture
 * them. The catalog fetch is React-cached and shared with the page under this
 * shell. A failed fetch means no gifts are SHOWN — the chrome must render
 * regardless, and the server still adds earned gifts to the order.
 */
async function loadGiftCatalog(): Promise<ResolvedGift[]> {
  try {
    return resolveGifts(await getCatalog());
  } catch {
    return [];
  }
}

export async function StoreShell({ children }: { children: ReactNode }) {
  const giftCatalog = await loadGiftCatalog();
  return (
    <>
      {/* Single duotone SVG filter (#pt-duotone) — referenced by .duotone. */}
      <DuotoneDefs />
      {/* CartProvider defaults to LocalStorageCartAdapter; pass the Woo
          adapter here when it lands — zero component changes. */}
      <CartProvider giftCatalog={giftCatalog}>
        {/* AgeGate overlays fully-SSR'd content — crawler-safe, no
            middleware/conditional rendering. */}
        <AgeGate />
        <div className="flex min-h-dvh flex-col">
          <AnnouncementBar />
          <Header />
          {/* Pages own their <main> landmark. */}
          <div className="flex-1">{children}</div>
          <Footer />
        </div>
        {/* Pinned savings bar — shows once the cart has earned a gift. */}
        <SavingsBar />
      </CartProvider>
    </>
  );
}

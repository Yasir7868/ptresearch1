"use client";

/**
 * MetaPageViews — reports a PageView to the Meta Pixel on each client-side
 * route change. The first page load is reported by the inline script in
 * MetaPixel, so the first run here is skipped.
 */

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { metaPageView } from "@/lib/meta/browser";

export function MetaPageViews() {
  const pathname = usePathname();
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    metaPageView();
  }, [pathname]);

  return null;
}

"use client";

/**
 * FooterColumn — one link column of the footer.
 *
 * Phones (owner request 2026-12-01): the column is a centred disclosure — the
 * heading is a button with a +/− mark and the links stay folded until it is
 * tapped, so the footer is three short rows instead of two long lists.
 * From md: a plain heading with the list always open, as before.
 *
 * The list stays in the DOM when folded (hidden with CSS below md only), so
 * the links are still there for crawlers and for wide screens.
 */

import { useId, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export function FooterColumn({
  heading,
  children,
}: {
  heading: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();

  return (
    <div className="border-t border-ice-rule md:border-0">
      <p className="mb-3 hidden font-extrabold md:block">{heading}</p>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 font-extrabold text-navy-ink md:hidden"
      >
        {heading}
        <span aria-hidden="true" className="w-3 text-[18px] leading-none text-cobalt">
          {open ? "−" : "+"}
        </span>
      </button>
      <div id={id} className={cn("pb-4 md:block md:pb-0", !open && "max-md:hidden")}>
        {children}
      </div>
    </div>
  );
}

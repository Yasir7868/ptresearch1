/**
 * CardLogos — the accepted card brands, as logos: Visa, American Express and
 * Discover. Shown in the footer of every page and on /checkout (payment
 * processor requirement, 2026-12). Mastercard is not accepted and is never
 * shown.
 *
 * Inline SVG so the marks need no network request and cannot fail to load.
 * Each is a white card tile carrying the brand's wordmark in its own colors;
 * the accessible name is the brand name. Server-safe.
 */

import { cn } from "@/lib/utils";

const TILE = "h-8 w-[52px] rounded-[5px] border border-[#d5dbe6] bg-white";

function Visa({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 52 32"
      role="img"
      aria-label="Visa"
      className={cn(TILE, className)}
    >
      <title>Visa</title>
      <text
        x="26"
        y="22"
        textAnchor="middle"
        fontFamily="Arial, Helvetica, sans-serif"
        fontSize="16"
        fontStyle="italic"
        fontWeight="900"
        letterSpacing="0.5"
        fill="#1A1F71"
      >
        VISA
      </text>
      <path d="M9 25.5h34" stroke="#F7B600" strokeWidth="1.6" />
    </svg>
  );
}

function Amex({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 52 32"
      role="img"
      aria-label="American Express"
      className={cn("h-8 w-[52px] rounded-[5px]", className)}
    >
      <title>American Express</title>
      <rect width="52" height="32" rx="4" fill="#016FD0" />
      <text
        x="26"
        y="14.5"
        textAnchor="middle"
        fontFamily="Arial, Helvetica, sans-serif"
        fontSize="7.4"
        fontWeight="900"
        letterSpacing="0.3"
        fill="#FFFFFF"
      >
        AMERICAN
      </text>
      <text
        x="26"
        y="23.5"
        textAnchor="middle"
        fontFamily="Arial, Helvetica, sans-serif"
        fontSize="7.4"
        fontWeight="900"
        letterSpacing="0.6"
        fill="#FFFFFF"
      >
        EXPRESS
      </text>
    </svg>
  );
}

function Discover({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 52 32"
      role="img"
      aria-label="Discover"
      className={cn(TILE, className)}
    >
      <title>Discover</title>
      <defs>
        <radialGradient id="pt-discover-dot" cx="35%" cy="35%" r="75%">
          <stop offset="0" stopColor="#FFB347" />
          <stop offset="1" stopColor="#F26E21" />
        </radialGradient>
      </defs>
      <text
        x="5"
        y="18.5"
        fontFamily="Arial, Helvetica, sans-serif"
        fontSize="6.6"
        fontWeight="700"
        letterSpacing="0.2"
        fill="#231F20"
      >
        DISC
      </text>
      <circle cx="26.4" cy="16.2" r="3.5" fill="url(#pt-discover-dot)" />
      <text
        x="30.8"
        y="18.5"
        fontFamily="Arial, Helvetica, sans-serif"
        fontSize="6.6"
        fontWeight="700"
        letterSpacing="0.2"
        fill="#231F20"
      >
        VER
      </text>
      <path d="M52 21v7a4 4 0 0 1-4 4H22c14-2 24-6 30-11Z" fill="#F26E21" />
    </svg>
  );
}

export function CardLogos({
  label,
  className,
}: {
  /** Accessible name for the group, e.g. "Accepted cards". */
  label: string;
  className?: string;
}) {
  return (
    <ul aria-label={label} className={cn("flex items-center gap-2", className)}>
      <li className="flex">
        <Visa />
      </li>
      <li className="flex">
        <Amex />
      </li>
      <li className="flex">
        <Discover />
      </li>
    </ul>
  );
}

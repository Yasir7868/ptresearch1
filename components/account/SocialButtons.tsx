/**
 * SocialButtons — "Continue with Google", above the email-and-password
 * forms. A plain link to /api/auth/google/start, so it works before
 * hydration; without Google credentials the block (and its "or" rule) is not
 * rendered at all.
 *
 * The mark and colors follow Google's sign-in button guidelines: the
 * four-color "G" on white with a grey border.
 */

import { accountCopy } from "@/content/account";
import { cn } from "@/lib/utils";

export interface SocialProviders {
  google: boolean;
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 18 18" aria-hidden="true" className="size-[18px] shrink-0">
      <path
        fill="#4285F4"
        d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18Z"
      />
      <path
        fill="#FBBC05"
        d="M3.97 10.72a5.4 5.4 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3.01-2.33Z"
      />
      <path
        fill="#EA4335"
        d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58Z"
      />
    </svg>
  );
}

const BUTTON =
  "inline-flex h-11 w-full items-center justify-center gap-2.5 rounded-[10px] text-[14.5px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green";

export function SocialButtons({
  providers,
  next,
  className,
}: {
  providers: SocialProviders;
  /** Where to land after signing in (validated server-side). */
  next: string;
  className?: string;
}) {
  if (!providers.google) return null;
  const query = `?next=${encodeURIComponent(next)}`;

  return (
    <div className={cn("flex flex-col gap-5", className)}>
      {/* A full page navigation to a Route Handler that redirects off-site:
          a plain anchor, not next/link. */}
      <a
        href={`/api/auth/google/start${query}`}
        className={cn(
          BUTTON,
          "border border-[#dadce0] bg-white text-[#1f1f1f] hover:bg-[#f7f8f8] hover:text-[#1f1f1f]"
        )}
      >
        <GoogleMark />
        {accountCopy.continueWithGoogle}
      </a>

      <div className="flex items-center gap-4" role="separator" aria-label={accountCopy.orWithEmail}>
        <span aria-hidden="true" className="h-px flex-1 bg-hairline" />
        <span aria-hidden="true" className="text-[12.5px] text-ink-muted">
          {accountCopy.orWithEmail}
        </span>
        <span aria-hidden="true" className="h-px flex-1 bg-hairline" />
      </div>
    </div>
  );
}

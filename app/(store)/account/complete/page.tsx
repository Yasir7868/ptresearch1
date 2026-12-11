/**
 * /account/complete — the last step of a first sign-in with Google.
 *
 * The provider has verified the person; this page collects what an account
 * still needs (Business Type, the Research Use Confirmation, the Terms) and
 * only then is the account created. Reached with a pending-signup cookie set
 * by /api/auth/<provider>/callback; without a live one there is nothing to
 * complete, so the visitor goes back to /account.
 */

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { accountCopy } from "@/content/account";
import { AdminConfigError } from "@/lib/admin/config";
import { readPendingToken } from "@/lib/customers/oauth-cookies";
import { readCustomerSession } from "@/lib/customers/session";
import { readPendingSignup, type PendingSignup } from "@/lib/customers/store";
import { CompleteSignupForm } from "@/components/account/CompleteSignupForm";

export const metadata: Metadata = {
  title: accountCopy.completeTitle,
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

async function loadPending(): Promise<PendingSignup | null> {
  const token = await readPendingToken();
  if (!token) return null;
  try {
    return readPendingSignup(token);
  } catch (err) {
    if (err instanceof AdminConfigError) return null;
    throw err;
  }
}

export default async function CompleteAccountPage() {
  if (await readCustomerSession()) redirect("/checkout");
  const pending = await loadPending();
  if (!pending) redirect("/account?error=signup_expired");

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-14 md:px-6 md:py-20">
      <div className="hairline-b mt-2 mb-8 pb-6">
        <h1 className="text-[clamp(1.9rem,3.4vw,3rem)]">{accountCopy.completeTitle}</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-muted">
          {accountCopy.completeBody}
        </p>
      </div>
      <CompleteSignupForm
        email={pending.email}
        firstName={pending.firstName}
        lastName={pending.lastName}
        providerLabel={accountCopy.providerNames[pending.provider]}
      />
    </main>
  );
}

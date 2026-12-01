"use client";

/**
 * CompleteSignupForm — /account/complete. Someone has just signed in with
 * Google for the first time: the provider has confirmed who they are
 * and their email, but an account also needs what no provider can supply — a
 * Business Type and the Research Use Confirmation (plus the Terms). The
 * account is created when this form is submitted, not before.
 */

import { useActionState, useId } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { IDLE } from "@/lib/admin/action-state";
import { completeSocialAccount } from "@/app/(store)/account/actions";
import { BUSINESS_TYPES, accountCopy } from "@/content/account";
import { compliance } from "@/content/compliance";

const LABEL = "text-[13px] font-medium text-ink";
const LINK =
  "font-medium text-green underline underline-offset-2 transition-colors hover:text-green-deep";

export function CompleteSignupForm({
  email,
  firstName,
  lastName,
  providerLabel,
}: {
  email: string;
  firstName: string;
  lastName: string;
  providerLabel: string;
}) {
  const [state, action, pending] = useActionState(completeSocialAccount, IDLE);
  const id = useId();
  const err = (name: string) =>
    state.status === "error" ? state.fieldErrors?.[name] : undefined;
  const fieldError = (name: string) =>
    err(name) ? (
      <p role="alert" className="text-[12.5px] leading-snug text-error">
        {err(name)}
      </p>
    ) : null;

  return (
    <form action={action} className="flex flex-col gap-5">
      {state.status === "error" && !state.fieldErrors ? (
        <p
          role="alert"
          className="rounded-xl border border-error/30 bg-error/5 px-4 py-3 text-[14px] leading-relaxed text-error"
        >
          {state.message}
        </p>
      ) : null}

      <div className="rounded-xl border border-hairline bg-surface px-4 py-3.5 text-[14px] leading-relaxed text-ink-muted">
        {accountCopy.completeSignedInWith(providerLabel)}{" "}
        <span className="font-medium break-all text-ink">{email}</span>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-first`} className={LABEL}>
            {accountCopy.firstNameLabel}
          </label>
          <Input
            id={`${id}-first`}
            name="firstName"
            defaultValue={firstName}
            autoComplete="given-name"
            required
            maxLength={80}
            aria-invalid={err("firstName") ? true : undefined}
            className="h-10"
          />
          {fieldError("firstName")}
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-last`} className={LABEL}>
            {accountCopy.lastNameLabel}
          </label>
          <Input
            id={`${id}-last`}
            name="lastName"
            defaultValue={lastName}
            autoComplete="family-name"
            required
            maxLength={80}
            aria-invalid={err("lastName") ? true : undefined}
            className="h-10"
          />
          {fieldError("lastName")}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-business`} className={LABEL}>
          {accountCopy.businessTypeLabel}
        </label>
        <select
          id={`${id}-business`}
          name="businessType"
          required
          defaultValue=""
          aria-invalid={err("businessType") ? true : undefined}
          className="h-10 w-full rounded-[10px] border border-hairline bg-surface px-3 text-[14px] text-ink outline-none transition-colors focus-visible:border-green aria-invalid:border-error"
        >
          <option value="" disabled>
            {accountCopy.businessTypePlaceholder}
          </option>
          {BUSINESS_TYPES.map((type) => (
            <option key={type} value={type}>
              {type}
            </option>
          ))}
        </select>
        {fieldError("businessType")}
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-tax`} className={LABEL}>
          {accountCopy.taxIdLabel}
        </label>
        <Input
          id={`${id}-tax`}
          name="taxId"
          autoComplete="off"
          maxLength={30}
          aria-invalid={err("taxId") ? true : undefined}
          className="data-num h-10"
        />
        {fieldError("taxId")}
      </div>

      <div className="flex flex-col gap-3.5 rounded-xl border border-hairline bg-warn-wash/50 p-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-ruo`} className="flex cursor-pointer items-start gap-3">
            <input
              id={`${id}-ruo`}
              name="researchUse"
              type="checkbox"
              required
              className="mt-0.5 size-[18px] shrink-0 cursor-pointer accent-[var(--color-green)]"
            />
            <span className="text-sm leading-relaxed text-ink">
              {compliance.researchUseConfirmation}
            </span>
          </label>
          {fieldError("researchUse")}
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-terms`} className="flex cursor-pointer items-start gap-3">
            <input
              id={`${id}-terms`}
              name="terms"
              type="checkbox"
              required
              className="mt-0.5 size-[18px] shrink-0 cursor-pointer accent-[var(--color-green)]"
            />
            <span className="text-sm leading-relaxed text-ink">
              {accountCopy.termsBefore}
              <Link href="/terms" target="_blank" className={LINK}>
                {accountCopy.termsLink}
              </Link>
              {accountCopy.termsAfter}
            </span>
          </label>
          {fieldError("terms")}
        </div>
      </div>

      <Button type="submit" disabled={pending} className="h-11 w-full text-sm sm:w-auto sm:px-10">
        {pending ? accountCopy.working : accountCopy.completeSubmit}
      </Button>
    </form>
  );
}

"use client";

/**
 * AuthPanel — "Sign in or create an account", the gate a signed-out visitor
 * meets on /checkout and /account. Two tabs over the two Server Actions
 * (app/(store)/account/actions.ts); on success the action redirects to `next`.
 *
 * Registration carries the two things the payment processor requires of it:
 * a required Business Type dropdown, and a required Research Use Confirmation
 * checkbox (content/compliance.ts) alongside the Terms checkbox. The browser's
 * own `required` checks are a convenience; the action validates all of it
 * again and returns per-field errors.
 *
 * Above the tabs: "Continue with Google" when this
 * deployment has credentials for (SocialButtons). A first social sign-in
 * finishes on /account/complete, which asks for the same Business Type and
 * confirmations.
 *
 * Native inputs and a native <select> on purpose: the form posts as FormData
 * with no client state to keep in step, and still submits before hydration.
 */

import { useActionState, useId, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { IDLE, type ActionState } from "@/lib/admin/action-state";
import { registerAccount, signInAccount } from "@/app/(store)/account/actions";
import {
  BUSINESS_TYPES,
  PASSWORD_MIN_LENGTH,
  accountCopy,
} from "@/content/account";
import { compliance } from "@/content/compliance";
import { cn } from "@/lib/utils";
import { SocialButtons, type SocialProviders } from "./SocialButtons";

type Mode = "signin" | "register";

const LABEL = "text-[13px] font-medium text-ink";
const SELECT =
  "h-10 w-full rounded-[10px] border border-hairline bg-surface px-3 text-[14px] text-ink outline-none transition-colors focus-visible:border-green aria-invalid:border-error";
const LINK =
  "font-medium text-green underline underline-offset-2 transition-colors hover:text-green-deep";

function errorFor(state: ActionState, name: string): string | undefined {
  return state.status === "error" ? state.fieldErrors?.[name] : undefined;
}

function FieldRow({
  id,
  label,
  error,
  help,
  children,
}: {
  id: string;
  label: string;
  error?: string | undefined;
  help?: string | undefined;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      {children}
      {help && !error ? (
        <p className="text-[12.5px] leading-snug text-ink-muted">{help}</p>
      ) : null}
      {error ? (
        <p role="alert" className="text-[12.5px] leading-snug text-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function FormAlert({ state }: { state: ActionState }) {
  if (state.status !== "error") return null;
  return (
    <p
      role="alert"
      className="rounded-xl border border-error/30 bg-error/5 px-4 py-3 text-[14px] leading-relaxed text-error"
    >
      {state.message}
    </p>
  );
}

function CheckRow({
  id,
  name,
  error,
  children,
}: {
  id: string;
  name: string;
  error?: string | undefined;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="flex cursor-pointer items-start gap-3">
        <input
          id={id}
          name={name}
          type="checkbox"
          required
          aria-invalid={error ? true : undefined}
          className="mt-0.5 size-[18px] shrink-0 cursor-pointer rounded border-hairline accent-[var(--color-green)]"
        />
        <span className="text-sm leading-relaxed text-ink">{children}</span>
      </label>
      {error ? (
        <p role="alert" className="pl-[30px] text-[12.5px] leading-snug text-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function SignInForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(signInAccount, IDLE);
  const id = useId();

  return (
    <form action={action} className="flex flex-col gap-5">
      <input type="hidden" name="next" value={next} />
      <FormAlert state={state} />

      <FieldRow id={`${id}-email`} label={accountCopy.emailLabel}>
        <Input
          id={`${id}-email`}
          name="email"
          type="email"
          autoComplete="email"
          required
          className="h-10"
        />
      </FieldRow>

      <FieldRow id={`${id}-password`} label={accountCopy.passwordLabel}>
        <Input
          id={`${id}-password`}
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="h-10"
        />
      </FieldRow>

      <Button type="submit" disabled={pending} className="h-11 w-full text-sm sm:w-auto sm:px-10">
        {pending ? accountCopy.working : accountCopy.signInSubmit}
      </Button>

      <p className="text-[13px] leading-relaxed text-ink-muted">
        {accountCopy.forgotPassword}{" "}
        <Link href="/contact" className={LINK}>
          {accountCopy.forgotPasswordHelp}
        </Link>
      </p>
    </form>
  );
}

function RegisterForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(registerAccount, IDLE);
  const id = useId();
  const err = (name: string) => errorFor(state, name);

  return (
    <form action={action} className="flex flex-col gap-5">
      <input type="hidden" name="next" value={next} />
      <FormAlert state={state} />

      <div className="grid gap-5 sm:grid-cols-2">
        <FieldRow id={`${id}-first`} label={accountCopy.firstNameLabel} error={err("firstName")}>
          <Input
            id={`${id}-first`}
            name="firstName"
            autoComplete="given-name"
            required
            maxLength={80}
            aria-invalid={err("firstName") ? true : undefined}
            className="h-10"
          />
        </FieldRow>
        <FieldRow id={`${id}-last`} label={accountCopy.lastNameLabel} error={err("lastName")}>
          <Input
            id={`${id}-last`}
            name="lastName"
            autoComplete="family-name"
            required
            maxLength={80}
            aria-invalid={err("lastName") ? true : undefined}
            className="h-10"
          />
        </FieldRow>
      </div>

      <FieldRow id={`${id}-email`} label={accountCopy.emailLabel} error={err("email")}>
        <Input
          id={`${id}-email`}
          name="email"
          type="email"
          autoComplete="email"
          required
          maxLength={200}
          aria-invalid={err("email") ? true : undefined}
          className="h-10"
        />
      </FieldRow>

      <div className="grid gap-5 sm:grid-cols-2">
        <FieldRow
          id={`${id}-password`}
          label={accountCopy.passwordLabel}
          error={err("password")}
          help={accountCopy.newPasswordHelp}
        >
          <Input
            id={`${id}-password`}
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={PASSWORD_MIN_LENGTH}
            maxLength={200}
            aria-invalid={err("password") ? true : undefined}
            className="h-10"
          />
        </FieldRow>
        <FieldRow
          id={`${id}-confirm`}
          label={accountCopy.confirmPasswordLabel}
          error={err("confirmPassword")}
        >
          <Input
            id={`${id}-confirm`}
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            required
            maxLength={200}
            aria-invalid={err("confirmPassword") ? true : undefined}
            className="h-10"
          />
        </FieldRow>
      </div>

      {/* Required Business Type — designates the use type; saved to the
          account and copied onto every order. */}
      <FieldRow
        id={`${id}-business`}
        label={accountCopy.businessTypeLabel}
        error={err("businessType")}
      >
        <select
          id={`${id}-business`}
          name="businessType"
          required
          defaultValue=""
          aria-invalid={err("businessType") ? true : undefined}
          className={SELECT}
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
      </FieldRow>

      <FieldRow id={`${id}-tax`} label={accountCopy.taxIdLabel} error={err("taxId")}>
        <Input
          id={`${id}-tax`}
          name="taxId"
          autoComplete="off"
          maxLength={30}
          aria-invalid={err("taxId") ? true : undefined}
          className="data-num h-10"
        />
      </FieldRow>

      {/* Required Research Use Confirmation, then the Terms. */}
      <div className="flex flex-col gap-3.5 rounded-xl border border-hairline bg-warn-wash/50 p-4">
        <CheckRow id={`${id}-ruo`} name="researchUse" error={err("researchUse")}>
          {compliance.researchUseConfirmation}
        </CheckRow>
        <CheckRow id={`${id}-terms`} name="terms" error={err("terms")}>
          {accountCopy.termsBefore}
          <Link href="/terms" target="_blank" className={LINK}>
            {accountCopy.termsLink}
          </Link>
          {accountCopy.termsAfter}
        </CheckRow>
      </div>

      <Button type="submit" disabled={pending} className="h-11 w-full text-sm sm:w-auto sm:px-10">
        {pending ? accountCopy.working : accountCopy.registerSubmit}
      </Button>
    </form>
  );
}

export function AuthPanel({
  next,
  initialMode = "signin",
  providers,
  notice,
  className,
}: {
  /** Where to land after signing in or registering (validated server-side). */
  next: string;
  initialMode?: Mode;
  /** Whether this deployment has Google sign-in credentials. */
  providers: SocialProviders;
  /** A message from a failed or cancelled Google sign-in. */
  notice?: string | undefined;
  className?: string;
}) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const tabs: { id: Mode; label: string }[] = [
    { id: "signin", label: accountCopy.tabSignIn },
    { id: "register", label: accountCopy.tabRegister },
  ];

  return (
    <div className={cn("flex flex-col gap-6", className)}>
      <div>
        <h2 className="text-[1.4rem]">{accountCopy.gateHeading}</h2>
        <p className="mt-2 text-[15px] leading-relaxed text-ink-muted">
          {accountCopy.gateBody}
        </p>
      </div>

      {notice ? (
        <p
          role="alert"
          className="rounded-xl border border-error/30 bg-error/5 px-4 py-3 text-[14px] leading-relaxed text-error"
        >
          {notice}
        </p>
      ) : null}

      <SocialButtons providers={providers} next={next} />

      <div role="tablist" aria-label={accountCopy.gateHeading} className="flex gap-2">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`auth-tab-${tab.id}`}
            aria-selected={mode === tab.id}
            aria-controls={`auth-panel-${tab.id}`}
            onClick={() => setMode(tab.id)}
            className={cn(
              "h-10 cursor-pointer rounded-full border px-5 text-[14px] font-medium transition-colors",
              mode === tab.id
                ? "border-green bg-green text-surface"
                : "border-hairline bg-surface text-ink hover:border-ink-muted/40"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        id={`auth-panel-${mode}`}
        aria-labelledby={`auth-tab-${mode}`}
      >
        {mode === "signin" ? <SignInForm next={next} /> : <RegisterForm next={next} />}
      </div>
    </div>
  );
}

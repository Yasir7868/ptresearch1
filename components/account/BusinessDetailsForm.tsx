"use client";

/**
 * BusinessDetailsForm — /account: change the Business Type and the optional
 * EIN / Tax ID saved on the account. Both pre-fill the checkout.
 */

import { useActionState, useId } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { IDLE } from "@/lib/admin/action-state";
import { updateBusinessDetails } from "@/app/(store)/account/actions";
import { BUSINESS_TYPES, accountCopy } from "@/content/account";

export function BusinessDetailsForm({
  businessType,
  taxId,
}: {
  businessType: string;
  taxId: string;
}) {
  const [state, action, pending] = useActionState(updateBusinessDetails, IDLE);
  const id = useId();
  const fieldError = (name: string) =>
    state.status === "error" ? state.fieldErrors?.[name] : undefined;
  // A stored value that is no longer offered still shows, rather than
  // silently switching the account to the first option.
  const options = (BUSINESS_TYPES as readonly string[]).includes(businessType)
    ? BUSINESS_TYPES
    : [businessType, ...BUSINESS_TYPES];

  return (
    <form action={action} className="flex flex-col gap-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-business`} className="text-[13px] font-medium text-ink">
            {accountCopy.businessTypeLabel}
          </label>
          <select
            id={`${id}-business`}
            name="businessType"
            required
            defaultValue={businessType}
            className="h-10 w-full rounded-[10px] border border-hairline bg-surface px-3 text-[14px] text-ink outline-none transition-colors focus-visible:border-green"
          >
            {options.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
          {fieldError("businessType") ? (
            <p role="alert" className="text-[12.5px] text-error">
              {fieldError("businessType")}
            </p>
          ) : null}
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-tax`} className="text-[13px] font-medium text-ink">
            {accountCopy.taxIdLabel}
          </label>
          <Input
            id={`${id}-tax`}
            name="taxId"
            defaultValue={taxId}
            autoComplete="off"
            maxLength={30}
            className="data-num h-10"
          />
          {fieldError("taxId") ? (
            <p role="alert" className="text-[12.5px] text-error">
              {fieldError("taxId")}
            </p>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" disabled={pending} className="h-10 px-6 text-sm">
          {pending ? accountCopy.working : accountCopy.saveDetails}
        </Button>
        {state.status === "success" ? (
          <p role="status" className="text-[14px] text-ok">
            {state.message}
          </p>
        ) : null}
        {state.status === "error" && !state.fieldErrors ? (
          <p role="alert" className="text-[14px] text-error">
            {state.message}
          </p>
        ) : null}
      </div>
    </form>
  );
}

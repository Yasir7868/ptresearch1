"use server";

/**
 * Customer account Server Actions: register, sign in, sign out, update the
 * business details. Used by the forms on /account and by the account gate on
 * /checkout (components/account/AuthPanel.tsx).
 *
 * Every field is validated here regardless of what the browser checked. The
 * two registration checkboxes — the Research Use Confirmation and the Terms —
 * are required server-side: an account cannot exist without both.
 *
 * Rate limits are per IP (lib/admin/rate-limit.ts); per-account lockout after
 * repeated wrong passwords lives in lib/customers/store.ts.
 */

import { redirect } from "next/navigation";
import { z } from "zod";
import { fail, ok, type ActionState } from "@/lib/admin/action-state";
import { AdminConfigError } from "@/lib/admin/config";
import { rateLimit } from "@/lib/admin/rate-limit";
import { requestMeta } from "@/lib/admin/session";
import {
  CustomerRuleError,
  completeSocialSignup,
  registerCustomer,
  updateCustomerBusiness,
  verifyCustomerLogin,
} from "@/lib/customers/store";
import {
  endCustomerSession,
  readCustomerSession,
  startCustomerSession,
} from "@/lib/customers/session";
import {
  BUSINESS_TYPES,
  PASSWORD_MIN_LENGTH,
  TAX_ID_PATTERN,
  accountCopy,
} from "@/content/account";
import { compliance } from "@/content/compliance";
import { clearPendingToken, readPendingToken } from "@/lib/customers/oauth-cookies";

const { errors } = accountCopy;
const WINDOW_MS = 10 * 60 * 1000;

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

/** Only ever redirect back into this site's own storefront pages. */
function safeNext(value: string): string {
  return /^\/(checkout|account|cart)(\/|$|\?)/.test(value) && !/[\\\s]/.test(value)
    ? value
    : "/account";
}

async function limited(bucket: string, max: number): Promise<ActionState | null> {
  const { ip } = await requestMeta();
  const { allowed, retryAfterMs } = rateLimit(
    `customer-${bucket}:${ip ?? "unknown"}`,
    max,
    WINDOW_MS
  );
  if (allowed) return null;
  return fail(errors.rateLimited(Math.max(1, Math.ceil(retryAfterMs / 60_000))));
}

function unexpected(err: unknown): ActionState {
  if (err instanceof AdminConfigError) return fail(errors.unavailable);
  console.error("[account] action failed", err);
  return fail(errors.generic);
}

const RegisterSchema = z
  .object({
    firstName: z.string().trim().min(1, errors.firstName).max(80, errors.firstName),
    lastName: z.string().trim().min(1, errors.lastName).max(80, errors.lastName),
    email: z.string().trim().toLowerCase().email(errors.email).max(200, errors.email),
    password: z
      .string()
      .min(PASSWORD_MIN_LENGTH, errors.password)
      .max(200, errors.passwordTooLong),
    confirmPassword: z.string(),
    businessType: z.enum(BUSINESS_TYPES, errors.businessType),
    taxId: z
      .string()
      .trim()
      .refine((v) => v === "" || TAX_ID_PATTERN.test(v), errors.taxId),
    researchUse: z.literal("on", compliance.researchUseRequired),
    terms: z.literal("on", errors.terms),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: errors.passwordMismatch,
    path: ["confirmPassword"],
  });

function fieldErrorsOf(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "");
    if (key && !out[key]) out[key] = issue.message;
  }
  return out;
}

export async function registerAccount(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const blocked = await limited("register", 10);
  if (blocked) return blocked;

  const parsed = RegisterSchema.safeParse({
    firstName: field(formData, "firstName"),
    lastName: field(formData, "lastName"),
    email: field(formData, "email"),
    password: field(formData, "password"),
    confirmPassword: field(formData, "confirmPassword"),
    businessType: field(formData, "businessType"),
    taxId: field(formData, "taxId"),
    researchUse: field(formData, "researchUse"),
    terms: field(formData, "terms"),
  });
  if (!parsed.success) {
    const fieldErrors = fieldErrorsOf(parsed.error);
    return fail(Object.values(fieldErrors)[0] ?? errors.generic, fieldErrors);
  }

  try {
    const customer = await registerCustomer({
      email: parsed.data.email,
      password: parsed.data.password,
      firstName: parsed.data.firstName,
      lastName: parsed.data.lastName,
      businessType: parsed.data.businessType,
      taxId: parsed.data.taxId || undefined,
    });
    await startCustomerSession(customer.id);
  } catch (err) {
    if (err instanceof CustomerRuleError && err.code === "email_taken") {
      return fail(errors.emailTaken, { email: errors.emailTaken });
    }
    return unexpected(err);
  }

  redirect(safeNext(field(formData, "next")));
}

export async function signInAccount(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const blocked = await limited("sign-in", 30);
  if (blocked) return blocked;

  const email = field(formData, "email").trim().toLowerCase();
  const password = field(formData, "password");
  if (!email || !password || password.length > 200) return fail(errors.invalidLogin);

  try {
    const result = await verifyCustomerLogin(email, password);
    if (!result.ok) {
      if (result.reason === "locked") {
        return fail(
          errors.locked(Math.max(1, Math.ceil((result.retryAt - Date.now()) / 60_000)))
        );
      }
      return fail(errors.invalidLogin);
    }
    await startCustomerSession(result.customer.id);
  } catch (err) {
    return unexpected(err);
  }

  redirect(safeNext(field(formData, "next")));
}

const CompleteSchema = z.object({
  firstName: z.string().trim().min(1, errors.firstName).max(80, errors.firstName),
  lastName: z.string().trim().min(1, errors.lastName).max(80, errors.lastName),
  businessType: z.enum(BUSINESS_TYPES, errors.businessType),
  taxId: z
    .string()
    .trim()
    .refine((v) => v === "" || TAX_ID_PATTERN.test(v), errors.taxId),
  researchUse: z.literal("on", compliance.researchUseRequired),
  terms: z.literal("on", errors.terms),
});

/**
 * Finish a first sign-in with Google (/account/complete). The email
 * and the provider identity come from the pending signup the callback stored
 * — never from this form — so the only things a person can choose here are
 * their name, business details and the two required confirmations.
 */
export async function completeSocialAccount(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const blocked = await limited("register", 10);
  if (blocked) return blocked;

  const token = await readPendingToken();
  if (!token) return fail(errors.signupExpired);

  const parsed = CompleteSchema.safeParse({
    firstName: field(formData, "firstName"),
    lastName: field(formData, "lastName"),
    businessType: field(formData, "businessType"),
    taxId: field(formData, "taxId"),
    researchUse: field(formData, "researchUse"),
    terms: field(formData, "terms"),
  });
  if (!parsed.success) {
    const fieldErrors = fieldErrorsOf(parsed.error);
    return fail(Object.values(fieldErrors)[0] ?? errors.generic, fieldErrors);
  }

  let next: string;
  try {
    const result = completeSocialSignup(token, {
      firstName: parsed.data.firstName,
      lastName: parsed.data.lastName,
      businessType: parsed.data.businessType,
      taxId: parsed.data.taxId || undefined,
    });
    next = result.next;
    await clearPendingToken();
    await startCustomerSession(result.customer.id);
  } catch (err) {
    if (err instanceof CustomerRuleError) {
      return fail(err.code === "email_taken" ? errors.emailTaken : errors.signupExpired);
    }
    return unexpected(err);
  }

  redirect(safeNext(next));
}

export async function signOutAccount(formData: FormData): Promise<void> {
  await endCustomerSession();
  redirect(safeNext(field(formData, "next")));
}

const BusinessSchema = z.object({
  businessType: z.enum(BUSINESS_TYPES, errors.businessType),
  taxId: z
    .string()
    .trim()
    .refine((v) => v === "" || TAX_ID_PATTERN.test(v), errors.taxId),
});

export async function updateBusinessDetails(
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const customer = await readCustomerSession();
  if (!customer) return fail(errors.invalidLogin);

  const parsed = BusinessSchema.safeParse({
    businessType: field(formData, "businessType"),
    taxId: field(formData, "taxId"),
  });
  if (!parsed.success) {
    const fieldErrors = fieldErrorsOf(parsed.error);
    return fail(Object.values(fieldErrors)[0] ?? errors.generic, fieldErrors);
  }

  try {
    updateCustomerBusiness(customer.id, {
      businessType: parsed.data.businessType,
      taxId: parsed.data.taxId || undefined,
    });
  } catch (err) {
    return unexpected(err);
  }
  return ok(accountCopy.detailsSaved);
}

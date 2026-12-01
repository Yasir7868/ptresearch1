/**
 * lib/customers/store.ts — SERVER-ONLY. Customer accounts for the storefront.
 *
 * An account with a password is required before an order can be placed
 * (payment processor review, 2026-11-30). Registration records the Business
 * Type and the moment the Research Use Confirmation and the Terms were
 * accepted; checkout repeats both attestations on every order.
 *
 * Customers are entirely separate from staff accounts (lib/admin/users.ts):
 * their own table, their own sessions, their own cookie. Nothing here grants
 * access to /admin.
 *
 * Passwords use the same scrypt scheme as staff accounts (lib/admin/password).
 * Five wrong passwords lock an account for 15 minutes; the sign-in path burns
 * the same hashing time whether or not the email exists, so response timing
 * does not reveal who has an account.
 *
 * SIGN IN WITH GOOGLE (lib/customers/oauth.ts) attaches a provider
 * identity to the same customer row. A first-time social sign-in does not
 * create an account by itself: the verified profile is parked as a pending
 * signup until the person has chosen a Business Type and ticked the Research
 * Use Confirmation and the Terms, exactly as a password registration must.
 *
 * There is no email service in this stack, so there is no self-service
 * password reset yet: the sign-in form sends people to Contact. Staff can set
 * a new password with setCustomerPassword() (scripts or a future admin page).
 */

import "server-only";
import { randomUUID } from "node:crypto";
import { db, transaction } from "@/lib/admin/db";
import {
  createToken,
  hashPassword,
  hashToken,
  needsRehash,
  verifyAgainstDummy,
  verifyPassword,
} from "@/lib/admin/password";
import { isBusinessType, type BusinessType } from "@/content/account";

export interface Customer {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  businessType: BusinessType | string;
  taxId: string | null;
  researchUseConfirmedAt: number;
  termsAcceptedAt: number;
  createdAt: number;
  /** False for an account that only signs in with Google. */
  hasPassword: boolean;
}

/**
 * Stored in password_hash for an account with no password. It is not a
 * scrypt record, so verifyPassword() rejects every password against it.
 */
const NO_PASSWORD = "none";

/** Registration failed for a reason that is safe to show the person. */
export class CustomerRuleError extends Error {
  constructor(
    message: string,
    readonly code: "email_taken" | "invalid"
  ) {
    super(message);
    this.name = "CustomerRuleError";
  }
}

const MAX_FAILED_LOGINS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

interface CustomerRow {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  password_hash: string;
  business_type: string;
  tax_id: string | null;
  research_use_confirmed_at: number;
  terms_accepted_at: number;
  status: string;
  failed_logins: number;
  locked_until: number | null;
  created_at: number;
}

const COLUMNS =
  "id, email, first_name, last_name, password_hash, business_type, tax_id, " +
  "research_use_confirmed_at, terms_accepted_at, status, failed_logins, locked_until, created_at";

export function toCustomer(row: CustomerRow): Customer {
  return {
    id: row.id,
    email: row.email,
    firstName: row.first_name,
    lastName: row.last_name,
    businessType: row.business_type,
    taxId: row.tax_id,
    researchUseConfirmedAt: row.research_use_confirmed_at,
    termsAcceptedAt: row.terms_accepted_at,
    createdAt: row.created_at,
    hasPassword: row.password_hash !== NO_PASSWORD,
  };
}

function rowByEmail(email: string): CustomerRow | undefined {
  return db()
    .prepare(`SELECT ${COLUMNS} FROM customers WHERE email = ?`)
    .get(email.trim().toLowerCase()) as CustomerRow | undefined;
}

function rowById(id: string): CustomerRow | undefined {
  return db().prepare(`SELECT ${COLUMNS} FROM customers WHERE id = ?`).get(id) as
    | CustomerRow
    | undefined;
}

export function getCustomer(id: string): Customer | null {
  const row = rowById(id);
  return row && row.status === "active" ? toCustomer(row) : null;
}

/**
 * Create an account. The caller has already validated the fields and confirmed
 * that both checkboxes were ticked; the timestamps recorded are "now".
 */
export async function registerCustomer(input: {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  businessType: string;
  taxId?: string | undefined;
}): Promise<Customer> {
  if (!isBusinessType(input.businessType)) {
    throw new CustomerRuleError("Select a business type.", "invalid");
  }
  const email = input.email.trim().toLowerCase();

  // Hash before touching the table so the slow work happens outside any lock,
  // and so an existing email costs the same time as a new one.
  const passwordHash = await hashPassword(input.password);
  if (rowByEmail(email)) {
    throw new CustomerRuleError("An account with this email already exists.", "email_taken");
  }

  const now = Date.now();
  const id = randomUUID();
  try {
    db()
      .prepare(
        `INSERT INTO customers (
           id, email, first_name, last_name, password_hash, business_type, tax_id,
           research_use_confirmed_at, terms_accepted_at, last_login_at, created_at, updated_at
         ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
      )
      .run(
        id,
        email,
        input.firstName.trim(),
        input.lastName.trim(),
        passwordHash,
        input.businessType,
        input.taxId?.trim() || null,
        now,
        now,
        now,
        now,
        now
      );
  } catch (err) {
    // Two registrations for one email racing each other: the UNIQUE index
    // settles it, and the loser is told the same thing as a plain duplicate.
    if (err instanceof Error && /UNIQUE/i.test(err.message)) {
      throw new CustomerRuleError("An account with this email already exists.", "email_taken");
    }
    throw err;
  }
  return toCustomer(rowById(id)!);
}

export type CustomerLoginResult =
  | { ok: true; customer: Customer }
  | { ok: false; reason: "invalid" }
  | { ok: false; reason: "locked"; retryAt: number };

export async function verifyCustomerLogin(
  email: string,
  password: string
): Promise<CustomerLoginResult> {
  const row = rowByEmail(email);
  const now = Date.now();

  if (!row || row.status !== "active") {
    await verifyAgainstDummy(password);
    return { ok: false, reason: "invalid" };
  }
  if (row.locked_until && row.locked_until > now) {
    await verifyAgainstDummy(password);
    return { ok: false, reason: "locked", retryAt: row.locked_until };
  }

  const valid = await verifyPassword(password, row.password_hash);
  if (!valid) {
    const failures = row.failed_logins + 1;
    if (failures >= MAX_FAILED_LOGINS) {
      const retryAt = now + LOCKOUT_MS;
      db()
        .prepare("UPDATE customers SET failed_logins = 0, locked_until = ? WHERE id = ?")
        .run(retryAt, row.id);
      return { ok: false, reason: "locked", retryAt };
    }
    db().prepare("UPDATE customers SET failed_logins = ? WHERE id = ?").run(failures, row.id);
    return { ok: false, reason: "invalid" };
  }

  const rehash = needsRehash(row.password_hash) ? await hashPassword(password) : null;
  db()
    .prepare(
      `UPDATE customers SET failed_logins = 0, locked_until = NULL, last_login_at = ?,
         password_hash = COALESCE(?, password_hash) WHERE id = ?`
    )
    .run(now, rehash, row.id);
  return { ok: true, customer: toCustomer(row) };
}

/** The business details a customer can change from /account. */
export function updateCustomerBusiness(
  id: string,
  input: { businessType: string; taxId?: string | undefined }
): void {
  if (!isBusinessType(input.businessType)) {
    throw new CustomerRuleError("Select a business type.", "invalid");
  }
  db()
    .prepare("UPDATE customers SET business_type = ?, tax_id = ?, updated_at = ? WHERE id = ?")
    .run(input.businessType, input.taxId?.trim() || null, Date.now(), id);
}

/**
 * Set a new password and end every session (staff-assisted reset: there is no
 * email service to send a reset link with).
 */
export async function setCustomerPassword(id: string, password: string): Promise<void> {
  const passwordHash = await hashPassword(password);
  const conn = db();
  conn
    .prepare(
      "UPDATE customers SET password_hash = ?, failed_logins = 0, locked_until = NULL, updated_at = ? WHERE id = ?"
    )
    .run(passwordHash, Date.now(), id);
  conn.prepare("DELETE FROM customer_sessions WHERE customer_id = ?").run(id);
}

// ---------------------------------------------------------------------------
// Sign in with Google
// ---------------------------------------------------------------------------

export type IdentityProvider = "google";

/** A provider profile that lib/customers/oauth.ts has already verified. */
export interface VerifiedIdentity {
  provider: IdentityProvider;
  subject: string;
  email: string | null;
  emailVerified: boolean;
  firstName: string;
  lastName: string;
}

const PENDING_TTL_MS = 30 * 60 * 1000;

export type SocialSignInResult =
  /** A known person: sign them in. */
  | { kind: "customer"; customer: Customer }
  /** A new person: the registration form still has to be completed. */
  | { kind: "pending"; token: string }
  | { kind: "refused"; reason: "no_email" | "email_unverified" };

/**
 * Decide what a verified provider sign-in means.
 *
 *  - The identity is already linked: that customer.
 *  - Not linked, but an account exists with the same email AND the provider
 *    vouches for the email: link it and sign in. Without that vouching the
 *    sign-in is refused — otherwise anyone able to create a provider account
 *    with an unverified address could walk into someone else's account.
 *  - Otherwise: park the profile as a pending signup.
 */
export function resolveSocialSignIn(identity: VerifiedIdentity, next: string): SocialSignInResult {
  const conn = db();
  const now = Date.now();

  const linked = conn
    .prepare("SELECT customer_id FROM customer_identities WHERE provider = ? AND subject = ?")
    .get(identity.provider, identity.subject) as { customer_id: string } | undefined;
  if (linked) {
    const customer = getCustomer(linked.customer_id);
    if (customer) {
      conn
        .prepare("UPDATE customer_identities SET last_used_at = ? WHERE provider = ? AND subject = ?")
        .run(now, identity.provider, identity.subject);
      conn.prepare("UPDATE customers SET last_login_at = ? WHERE id = ?").run(now, customer.id);
      return { kind: "customer", customer };
    }
  }

  if (!identity.email) return { kind: "refused", reason: "no_email" };

  const existing = rowByEmail(identity.email);
  if (existing) {
    if (!identity.emailVerified || existing.status !== "active") {
      return { kind: "refused", reason: "email_unverified" };
    }
    conn
      .prepare(
        `INSERT OR REPLACE INTO customer_identities
           (provider, subject, customer_id, email, created_at, last_used_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(identity.provider, identity.subject, existing.id, identity.email, now, now);
    conn.prepare("UPDATE customers SET last_login_at = ? WHERE id = ?").run(now, existing.id);
    return { kind: "customer", customer: toCustomer(existing) };
  }

  const token = createToken();
  conn.prepare("DELETE FROM customer_pending_signups WHERE expires_at <= ?").run(now);
  conn
    .prepare(
      `INSERT INTO customer_pending_signups
         (id, provider, subject, email, first_name, last_name, next, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      hashToken(token),
      identity.provider,
      identity.subject,
      identity.email,
      identity.firstName,
      identity.lastName,
      next,
      now,
      now + PENDING_TTL_MS
    );
  return { kind: "pending", token };
}

export interface PendingSignup {
  provider: IdentityProvider;
  email: string;
  firstName: string;
  lastName: string;
  next: string;
}

interface PendingRow {
  provider: string;
  subject: string;
  email: string;
  first_name: string;
  last_name: string;
  next: string;
  expires_at: number;
}

function pendingRow(token: string): PendingRow | undefined {
  if (!token || token.length > 200) return undefined;
  const row = db()
    .prepare(
      `SELECT provider, subject, email, first_name, last_name, next, expires_at
         FROM customer_pending_signups WHERE id = ?`
    )
    .get(hashToken(token)) as PendingRow | undefined;
  return row && row.expires_at > Date.now() ? row : undefined;
}

/** The parked profile for a pending-signup cookie, or null if it has lapsed. */
export function readPendingSignup(token: string): PendingSignup | null {
  const row = pendingRow(token);
  return row
    ? {
        provider: row.provider as IdentityProvider,
        email: row.email,
        firstName: row.first_name,
        lastName: row.last_name,
        next: row.next,
      }
    : null;
}

/**
 * Finish a social registration: create the customer (no password), link the
 * provider identity and consume the pending signup, all or nothing. The
 * caller has validated the fields and both checkboxes.
 */
export function completeSocialSignup(
  token: string,
  input: { firstName: string; lastName: string; businessType: string; taxId?: string | undefined }
): { customer: Customer; next: string } {
  if (!isBusinessType(input.businessType)) {
    throw new CustomerRuleError("Select a business type.", "invalid");
  }
  const pending = pendingRow(token);
  if (!pending) throw new CustomerRuleError("This sign-in has expired.", "invalid");

  const id = randomUUID();
  const now = Date.now();
  try {
    transaction(() => {
      const conn = db();
      conn
        .prepare(
          `INSERT INTO customers (
             id, email, first_name, last_name, password_hash, business_type, tax_id,
             research_use_confirmed_at, terms_accepted_at, last_login_at, created_at, updated_at
           ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
        )
        .run(
          id,
          pending.email,
          input.firstName.trim(),
          input.lastName.trim(),
          NO_PASSWORD,
          input.businessType,
          input.taxId?.trim() || null,
          now,
          now,
          now,
          now,
          now
        );
      conn
        .prepare(
          `INSERT INTO customer_identities
             (provider, subject, customer_id, email, created_at, last_used_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(pending.provider, pending.subject, id, pending.email, now, now);
      conn.prepare("DELETE FROM customer_pending_signups WHERE id = ?").run(hashToken(token));
    });
  } catch (err) {
    if (err instanceof Error && /UNIQUE/i.test(err.message)) {
      throw new CustomerRuleError("An account with this email already exists.", "email_taken");
    }
    throw err;
  }
  return { customer: toCustomer(rowById(id)!), next: pending.next };
}

/** Which providers a customer can sign in with (shown on /account). */
export function listIdentityProviders(customerId: string): IdentityProvider[] {
  const rows = db()
    .prepare("SELECT provider FROM customer_identities WHERE customer_id = ? ORDER BY created_at")
    .all(customerId) as { provider: string }[];
  return rows.map((r) => r.provider as IdentityProvider);
}

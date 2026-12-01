/**
 * lib/customers/session.ts — SERVER-ONLY. Customer sign-in sessions.
 *
 * Same scheme as staff sessions (lib/admin/session.ts), kept deliberately
 * apart: a different cookie name and a different table, so a customer session
 * token is meaningless to the admin panel and the other way round.
 *
 * The browser holds a random 256-bit token in an httpOnly, SameSite=Lax cookie
 * (`__Host-` prefixed and Secure in production); the database stores only its
 * SHA-256. Lifetime: 30 days absolute, ended after 14 days without activity.
 *
 * Cookies can only be set in Server Actions and Route Handlers (Next 16), so
 * start/end are only called from there. Reading works anywhere on the server.
 *
 * If the database is not configured (a preview deploy without a volume),
 * reading a session returns null rather than throwing: the storefront must
 * still render, and checkout then simply asks the visitor to sign in.
 */

import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { db } from "@/lib/admin/db";
import { AdminConfigError, IS_PRODUCTION } from "@/lib/admin/config";
import { createToken, hashToken } from "@/lib/admin/password";
import { requestMeta } from "@/lib/admin/session";
import { getCustomer, type Customer } from "./store";

export const CUSTOMER_COOKIE = IS_PRODUCTION ? "__Host-pt_customer" : "pt_customer";

const ABSOLUTE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const IDLE_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const TOUCH_EVERY_MS = 5 * 60 * 1000;

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: IS_PRODUCTION,
  sameSite: "lax",
  path: "/",
} as const;

export async function startCustomerSession(customerId: string): Promise<void> {
  const token = createToken();
  const now = Date.now();
  const { ip, userAgent } = await requestMeta();

  const conn = db();
  conn
    .prepare("DELETE FROM customer_sessions WHERE expires_at <= ? OR last_seen_at <= ?")
    .run(now, now - IDLE_TTL_MS);
  conn
    .prepare(
      `INSERT INTO customer_sessions (id, customer_id, created_at, expires_at, last_seen_at, ip, user_agent)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(hashToken(token), customerId, now, now + ABSOLUTE_TTL_MS, now, ip, userAgent);

  (await cookies()).set(CUSTOMER_COOKIE, token, {
    ...COOKIE_OPTIONS,
    maxAge: ABSOLUTE_TTL_MS / 1000,
  });
}

/**
 * The signed-in customer for this request, or null. Memoized per render pass.
 * Checked against the database every time, so a removed or disabled account
 * is signed out at once.
 */
export const readCustomerSession = cache(async (): Promise<Customer | null> => {
  const token = (await cookies()).get(CUSTOMER_COOKIE)?.value;
  if (!token || token.length > 200) return null;

  try {
    const id = hashToken(token);
    const row = db()
      .prepare(
        "SELECT customer_id, expires_at, last_seen_at FROM customer_sessions WHERE id = ?"
      )
      .get(id) as
      | { customer_id: string; expires_at: number; last_seen_at: number }
      | undefined;
    if (!row) return null;

    const now = Date.now();
    if (row.expires_at <= now || row.last_seen_at <= now - IDLE_TTL_MS) {
      db().prepare("DELETE FROM customer_sessions WHERE id = ?").run(id);
      return null;
    }

    const customer = getCustomer(row.customer_id);
    if (!customer) {
      db().prepare("DELETE FROM customer_sessions WHERE id = ?").run(id);
      return null;
    }

    if (now - row.last_seen_at > TOUCH_EVERY_MS) {
      db().prepare("UPDATE customer_sessions SET last_seen_at = ? WHERE id = ?").run(now, id);
    }
    return customer;
  } catch (err) {
    if (err instanceof AdminConfigError) return null;
    throw err;
  }
});

export async function endCustomerSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(CUSTOMER_COOKIE)?.value;
  if (token) {
    try {
      db().prepare("DELETE FROM customer_sessions WHERE id = ?").run(hashToken(token));
    } catch (err) {
      if (!(err instanceof AdminConfigError)) throw err;
    }
  }
  // Expire with the attributes it was set with: browsers ignore a __Host-
  // cookie update that lacks Secure.
  jar.set(CUSTOMER_COOKIE, "", { ...COOKIE_OPTIONS, maxAge: 0 });
}

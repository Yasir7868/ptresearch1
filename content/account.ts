/**
 * content/account.ts — customer accounts: the Business Type options and every
 * string on the sign-in / registration forms and the /account page.
 *
 * Client-safe (no server imports): the forms and the server validation both
 * read the same option list, so a value the dropdown offers is always one the
 * server accepts.
 *
 * WHY ACCOUNTS EXIST (payment processor review, 2026-11-30): an account with a
 * password is required before an order can be placed; registration carries a
 * required Business Type that designates the use type, and a required
 * Research Use Confirmation (content/compliance.ts).
 */

/** Stored on the account and on every order. Order here = order in the list. */
export const BUSINESS_TYPES = [
  "Researcher",
  "Laboratory Use",
  "Chemical Supply",
  "Academic Institution",
  "Commercial Laboratory",
  "Clinical Research",
] as const;

export type BusinessType = (typeof BUSINESS_TYPES)[number];

export function isBusinessType(value: unknown): value is BusinessType {
  return (
    typeof value === "string" &&
    (BUSINESS_TYPES as readonly string[]).includes(value)
  );
}

/** Minimum password length. Checked in the browser and again on the server. */
export const PASSWORD_MIN_LENGTH = 8;

/**
 * EIN / Tax ID: optional everywhere. Digits, letters and dashes — an EIN is
 * "12-3456789", but resale and foreign tax ids vary, so only the shape is
 * bounded.
 */
export const TAX_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 -]{3,29}$/;

export const accountCopy = {
  title: "Account",
  metaDescription:
    "Sign in or create your Primetime Research account. An account is required to place an order.",

  // The gate shown on /checkout and /account to a signed-out visitor.
  gateHeading: "Sign in or create an account",
  gateBody:
    "An account is required to place an order. It takes a minute, and your details are saved for next time.",
  tabSignIn: "Sign in",
  tabRegister: "Create account",

  // Sign in with Google (lib/customers/oauth.ts).
  continueWithGoogle: "Continue with Google",
  orWithEmail: "or use your email",
  providerNames: { google: "Google" } as Record<string, string>,
  // /account/complete — the step after a FIRST Google sign-in.
  completeTitle: "Complete your account",
  completeBody:
    "One more step. Every account needs a business type and a research use confirmation before it can place an order.",
  completeSignedInWith: (provider: string) => `Signed in with ${provider} as`,
  completeSubmit: "Create account",
  signInMethodsLabel: "Sign-in methods",
  signInMethodPassword: "Email and password",

  emailLabel: "Email address",
  passwordLabel: "Password",
  newPasswordHelp: `At least ${PASSWORD_MIN_LENGTH} characters.`,
  confirmPasswordLabel: "Confirm password",
  firstNameLabel: "First name",
  lastNameLabel: "Last name",
  businessTypeLabel: "Business type",
  businessTypePlaceholder: "Select a business type…",
  taxIdLabel: "EIN / Tax ID (optional)",

  termsBefore: "I have read and agree to the website ",
  termsLink: "terms and conditions",
  termsAfter: "",

  signInSubmit: "Sign in",
  registerSubmit: "Create account",
  working: "One moment…",
  forgotPassword: "Forgot your password?",
  forgotPasswordHelp: "Contact us and we will help you reset it.",

  // Validation and sign-in errors. Deliberately the same message whether the
  // email exists or not.
  errors: {
    email: "Enter a valid email address.",
    password: `Use a password of at least ${PASSWORD_MIN_LENGTH} characters.`,
    passwordTooLong: "Use a password of 200 characters or fewer.",
    passwordMismatch: "The two passwords do not match.",
    firstName: "Enter a first name.",
    lastName: "Enter a last name.",
    businessType: "Select a business type.",
    taxId: "Enter a valid EIN / Tax ID, or leave it blank.",
    terms: "Please read and accept the terms and conditions to continue.",
    invalidLogin: "That email and password do not match an account.",
    locked: (minutes: number) =>
      `Too many incorrect passwords. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`,
    rateLimited: (minutes: number) =>
      `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`,
    emailTaken:
      "An account with this email already exists. Sign in instead.",
    unavailable:
      "Accounts are not available right now. Please try again shortly or contact us.",
    signupExpired:
      "That sign-in has expired. Please sign in again to finish creating your account.",
    // /account?error=<code>, set by the Google callback.
    oauth: {
      cancelled: "Sign-in was cancelled. You can try again, or use your email and password.",
      signin_failed: "We could not complete that sign-in. Please try again, or use your email and password.",
      // One per stage (app/api/auth/[provider]/callback) so a report of a failed
      // sign-in says where it failed; the wording stays the same for the person.
      signin_cookie: "That sign-in could not be matched to this browser. Please make sure cookies are allowed for this site and try again.",
      signin_state: "We could not complete that sign-in. Please try again, or use your email and password.",
      signin_client: "Sign in with Google is not available right now. Please use your email and password.",
      signin_exchange: "That sign-in has expired. Please try again, or use your email and password.",
      signin_verify: "We could not complete that sign-in. Please try again, or use your email and password.",
      signin_error: "We could not complete that sign-in. Please try again, or use your email and password.",
      provider_unavailable: "That sign-in option is not available right now. Please use your email and password.",
      rate_limited: "Too many sign-in attempts. Please wait a few minutes and try again.",
      no_email: "That account did not share an email address, which we need for order receipts. Please create an account with your email instead.",
      email_unverified: "An account with this email already exists. Please sign in with your email and password.",
      unavailable: "Accounts are not available right now. Please try again shortly or contact us.",
      signup_expired: "That sign-in has expired. Please sign in again to finish creating your account.",
    } as Record<string, string>,
    generic: "Something went wrong. Please try again.",
  },

  // /account, signed in.
  detailsHeading: "Your details",
  nameLabel: "Name",
  businessTypeValueLabel: "Business type",
  taxIdValueLabel: "EIN / Tax ID",
  taxIdNone: "Not provided",
  memberSinceLabel: "Account created",
  saveDetails: "Save details",
  detailsSaved: "Your details were saved.",
  signOut: "Sign out",
  ordersHeading: "Your orders",
  ordersEmpty: "You have not placed an order yet.",
  ordersShop: "Browse the catalog",
  orderColumns: {
    order: "Order",
    placed: "Placed",
    status: "Status",
    total: "Total",
  },
  viewOrder: "View",
} as const;

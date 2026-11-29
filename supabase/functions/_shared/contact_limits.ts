// What a message to support may hold (ADR 0180), shared with the app, which checks a guest's
// address and the message's length as the functions do.
// This file imports nothing, so that the app can bundle it.

/** The longest message. */
export const MAX_MESSAGE = 2000;

/** The longest address to reply to. */
export const MAX_EMAIL = 254;

/** The technical details a bug report may carry, as the app shows them before sending. */
export const BUG_DETAILS = ['app', 'system', 'device', 'language'] as const;
export type BugDetails = Partial<Record<(typeof BUG_DETAILS)[number], string>>;

/** The longest technical detail. */
export const MAX_DETAIL = 100;

/** Whether an address to reply to is one the functions take. */
export function isContactEmail(email: string): boolean {
  return email.length <= MAX_EMAIL && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

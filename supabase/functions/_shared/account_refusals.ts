// Why the account's Edge Functions refuse (ADR 0095), as they answer `{ error }`. The app tells
// the user by these, so a new or renamed one fails its typecheck until it says what it means.

export type AccountRefusal =
  | 'method_not_allowed'
  | 'unavailable'
  | 'no_email'
  | 'too_soon'
  | 'too_many_codes'
  | 'proof_required'
  | 'wrong_code'
  | 'code_expired'
  | 'password_recently_changed'
  | 'too_many_tries'
  // Apple did not confirm, as for a code used or too old (ADR 0187).
  | 'apple_refused'
  // Another Apple Account confirmed than the one the account signs in with.
  | 'apple_mismatch';

/**
 * Why the Send Email Hook refuses a code past five a day (ADR 0179), which Auth hands the app as
 * the message of a 429.
 */
export const TOO_MANY_EMAILS = 'too_many_emails';

/** The answer that refuses, with why. */
export function refused(reason: AccountRefusal, status: number): Response {
  return Response.json({ error: reason }, { status });
}

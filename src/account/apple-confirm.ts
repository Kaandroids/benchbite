// Asking Apple's sheet who the person is, shared by signing in (apple.ts) and deleting an account
// that signs in with Apple (ADR 0187). It imports nothing of the account's, so that account.ts can
// use it.
import * as AppleAuthentication from 'expo-apple-authentication';
import { applicationId } from 'expo-application';

/** The person closed Apple's sheet; nothing to tell them. */
const CANCELLED = 'ERR_REQUEST_CANCELED';

/** What `ask` gave, or null when the person closed Apple's sheet. */
export async function unlessClosed<T>(ask: () => Promise<T>): Promise<T | null> {
  try {
    return await ask();
  } catch (error) {
    if ((error as { code?: string }).code === CANCELLED) {
      return null;
    }
    throw error;
  }
}

/** Apple's confirmation, which delete-account trades for Apple's tokens and revokes. */
export type AppleConfirmation = { code: string; clientId: string };

/**
 * Asks Apple to confirm the person, for deleting their account: Apple's fresh authorization code
 * and the bundle id it was given to, or null when they closed the sheet.
 */
export async function confirmWithApple(): Promise<AppleConfirmation | null> {
  const credential = await unlessClosed(() =>
    AppleAuthentication.signInAsync({ requestedScopes: [] }),
  );
  if (!credential) {
    return null;
  }
  if (!credential.authorizationCode || !applicationId) {
    throw new Error('Apple gave no authorization code');
  }
  return { code: credential.authorizationCode, clientId: applicationId };
}

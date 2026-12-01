// Sign in with Google (ADR 0185), with Google's own sheet from the app's native module; what is
// done with its token is in id-token.
import { useState } from 'react';

import { NativeGoogleSignIn } from '@/modules/google-sign-in';

import { useContinueWithIdToken, useIdTokenSignIn } from './id-token';

/**
 * Whether Sign in with Google can be offered here: on iOS and Android, in a build with the native
 * module and Google's client ids.
 */
export function useGoogleAvailable(): boolean {
  // Read once: a native call, on every keystroke of the form otherwise, for what never changes.
  const [configured] = useState(() => NativeGoogleSignIn?.isConfigured() ?? false);
  return configured;
}

/** Asks Google who the person is: the ID token, or null when they closed the sheet. */
async function askGoogle(hashedNonce: string): Promise<string | null> {
  if (!NativeGoogleSignIn) {
    throw new Error('This build has no Google sign-in');
  }
  return NativeGoogleSignIn.signIn(hashedNonce);
}

/** Continues with Google: links a guest's Google Account, or signs in with it (`id-token`). */
export const useContinueWithGoogle = () =>
  useContinueWithIdToken('google', askGoogle, 'Could not continue with Google');

/** Logs in to the account of a Google Account, as when it already belongs to another account. */
export const useGoogleSignIn = () =>
  useIdTokenSignIn('google', askGoogle, 'Could not log in with Google');

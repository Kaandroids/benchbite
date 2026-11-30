// Sign in with Apple (ADR 0184): the system's sheet gives an ID token, which Supabase Auth checks
// against Apple's keys. A guest links it to the same user, so its id and data stay; someone without
// a session, or one whose Apple ID already has an account, signs in with it.
import * as AppleAuthentication from 'expo-apple-authentication';
import { CryptoDigestAlgorithm, digestStringAsync, randomUUID } from 'expo-crypto';
import { AuthApiError, isAuthApiError } from '@supabase/supabase-js';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Platform } from 'react-native';

import { supabase } from '@/lib/supabase';
import { useSession } from '@/providers/session-provider';

/** What Apple's sheet gave: the ID token, and the nonce whose hash it carries. */
type AppleCredential = { token: string; nonce: string };

/** The person closed Apple's sheet; nothing to tell them. */
const CANCELLED = 'ERR_REQUEST_CANCELED';

/** Whether Sign in with Apple can be offered here: iOS 13 and later, never Android. */
export function useAppleAvailable(): boolean {
  const { data } = useQuery({
    queryKey: ['apple', 'available'],
    queryFn: () => AppleAuthentication.isAvailableAsync(),
    enabled: Platform.OS === 'ios',
    staleTime: Infinity,
  });
  return data === true;
}

/**
 * Asks Apple who the person is, or null when they closed the sheet. Apple gets the nonce's SHA-256
 * and puts it in the token; Supabase gets the nonce itself and checks the two, so a token caught
 * on the way cannot be sent again.
 */
async function appleCredential(): Promise<AppleCredential | null> {
  const nonce = randomUUID();
  const hashed = await digestStringAsync(CryptoDigestAlgorithm.SHA256, nonce);
  try {
    const credential = await AppleAuthentication.signInAsync({
      nonce: hashed,
      // The email is the account's address; Apple may give a relay that hides it.
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL],
    });
    if (!credential.identityToken) {
      throw new Error('Apple gave no identity token');
    }
    return { token: credential.identityToken, nonce };
  } catch (error) {
    if ((error as { code?: string }).code === CANCELLED) {
      return null;
    }
    throw error;
  }
}

/** What continuing with Apple did: made the guest an account, signed in, or nothing. */
export type AppleOutcome = 'linked' | 'signedIn' | 'cancelled';

/**
 * Continues with Apple: a guest's Apple ID is linked to the guest, who becomes an account with all
 * their data; anyone else signs in to the account of that Apple ID, made for it if there is none,
 * as logging in with an email does for an account that is signed in.
 * An Apple ID that already belongs to another account cannot be linked: the screen offers to log
 * in to that account with `useAppleSignIn`, which leaves the guest's data behind.
 */
export function useContinueWithApple() {
  const session = useSession();
  const user = session.status === 'ready' ? session.session.user : null;
  return useMutation({
    meta: { where: 'Could not continue with Apple' },
    mutationFn: async (): Promise<AppleOutcome> => {
      const credential = await appleCredential();
      if (!credential) {
        return 'cancelled';
      }
      if (!user?.is_anonymous) {
        await signInWithApple(credential);
        return 'signedIn';
      }
      const { error } = await supabase.auth.linkIdentity({ provider: 'apple', ...credential });
      // A guest takes the Apple ID's email when it links: one that another account has is refused
      // as taken, which to the person is the same as the Apple ID belonging to that account.
      if (isAuthApiError(error) && error.code === 'email_exists') {
        throw new AuthApiError(error.message, error.status, 'identity_already_exists');
      }
      if (error) {
        throw error;
      }
      return 'linked';
    },
  });
}

/** Logs in to the account of an Apple ID, as when it already belongs to another account. */
export function useAppleSignIn() {
  return useMutation({
    meta: { where: 'Could not log in with Apple' },
    mutationFn: async (): Promise<AppleOutcome> => {
      const credential = await appleCredential();
      if (!credential) {
        return 'cancelled';
      }
      await signInWithApple(credential);
      return 'signedIn';
    },
  });
}

// No captcha: Auth does not check one for an ID token, which Apple's signature and the nonce prove.
async function signInWithApple({ token, nonce }: AppleCredential) {
  const { error } = await supabase.auth.signInWithIdToken({ provider: 'apple', token, nonce });
  if (error) {
    throw error;
  }
}

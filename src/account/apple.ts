// Sign in with Apple (ADR 0184), with the system's sheet; what is done with its token is in id-token.
import * as AppleAuthentication from 'expo-apple-authentication';
import { useQuery } from '@tanstack/react-query';
import { Platform } from 'react-native';

import { useContinueWithIdToken, useIdTokenSignIn } from './id-token';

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

/** Asks Apple who the person is: the ID token, or null when they closed the sheet. */
async function askApple(hashedNonce: string): Promise<string | null> {
  try {
    const credential = await AppleAuthentication.signInAsync({
      nonce: hashedNonce,
      // The email is the account's address; Apple may give a relay that hides it.
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL],
    });
    if (!credential.identityToken) {
      throw new Error('Apple gave no identity token');
    }
    return credential.identityToken;
  } catch (error) {
    if ((error as { code?: string }).code === CANCELLED) {
      return null;
    }
    throw error;
  }
}

/** Continues with Apple: links a guest's Apple Account, or signs in with it (`id-token`). */
export const useContinueWithApple = () =>
  useContinueWithIdToken('apple', askApple, 'Could not continue with Apple');

/** Logs in to the account of an Apple Account, as when it already belongs to another account. */
export const useAppleSignIn = () =>
  useIdTokenSignIn('apple', askApple, 'Could not log in with Apple');

// Sign in with Apple (ADR 0184), with the system's sheet; what is done with its token is in id-token.
import * as AppleAuthentication from 'expo-apple-authentication';
import { useQuery } from '@tanstack/react-query';
import { Platform } from 'react-native';

import { useSessionUser } from '@/providers/session-provider';

import { unlessClosed } from './apple-confirm';
import { useContinueWithIdToken, useIdTokenSignIn } from './id-token';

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
  const credential = await unlessClosed(() =>
    AppleAuthentication.signInAsync({
      nonce: hashedNonce,
      // The email is the account's address; Apple may give a relay that hides it.
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL],
    }),
  );
  if (!credential) {
    return null;
  }
  if (!credential.identityToken) {
    throw new Error('Apple gave no identity token');
  }
  return credential.identityToken;
}

/**
 * Whether the account signs in with Apple and can confirm with Apple here, as deleting it then
 * asks, to revoke Apple's token (ADR 0187): on iOS only.
 */
export function useConfirmsWithApple(): boolean {
  const available = useAppleAvailable();
  const providers = useSessionUser()?.app_metadata.providers as string[] | undefined;
  return available && providers?.includes('apple') === true;
}

/** Continues with Apple: links a guest's Apple Account, or signs in with it (`id-token`). */
export const useContinueWithApple = () =>
  useContinueWithIdToken('apple', askApple, 'Could not continue with Apple');

/** Logs in to the account of an Apple Account, as when it already belongs to another account. */
export const useAppleSignIn = () =>
  useIdTokenSignIn('apple', askApple, 'Could not log in with Apple');

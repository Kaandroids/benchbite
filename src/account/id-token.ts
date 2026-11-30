// Signing in with an ID token from Apple or Google (ADR 0184): the system's own sheet gives the
// token, which Supabase Auth checks against the provider's keys. A guest links it to the same user,
// so its id and data stay; anyone else signs in with it.
import { CryptoDigestAlgorithm, digestStringAsync, randomUUID } from 'expo-crypto';
import { isAuthApiError } from '@supabase/supabase-js';
import { useMutation } from '@tanstack/react-query';

import { supabase } from '@/lib/supabase';
import { useSessionUser } from '@/providers/session-provider';

import { IdentityTaken } from './account';

export type IdTokenProvider = 'apple' | 'google';

/** What the provider's sheet gave: the ID token, and the nonce whose hash it carries. */
export type IdTokenCredential = { token: string; nonce: string };

/** Asks the provider for an ID token carrying `hashedNonce`: the token, or null when closed. */
export type AskProvider = (hashedNonce: string) => Promise<string | null>;

/** What continuing with a provider did: made the guest an account, signed in, or nothing. */
export type SignInOutcome = 'linked' | 'signedIn' | 'cancelled';

/**
 * The provider's ID token, or null when the person closed its sheet. The provider gets the nonce's
 * SHA-256 and puts it in the token; Supabase gets the nonce itself and checks the two, so a token
 * caught on the way cannot be sent again.
 */
async function credential(ask: AskProvider): Promise<IdTokenCredential | null> {
  const nonce = randomUUID();
  const token = await ask(await digestStringAsync(CryptoDigestAlgorithm.SHA256, nonce));
  return token === null ? null : { token, nonce };
}

/**
 * Continues with a provider: a guest's identity is linked to the guest, who becomes an account with
 * all their data; anyone else signs in to the account of that identity, made for it if there is
 * none, as logging in with an email does for an account that is signed in.
 * An identity that already belongs to another account cannot be linked: the screen offers to log in
 * to that account with `useIdTokenSignIn`, which leaves the guest's data behind.
 */
export function useContinueWithIdToken(provider: IdTokenProvider, ask: AskProvider, where: string) {
  const user = useSessionUser();
  return useMutation({
    meta: { where },
    mutationFn: async (): Promise<SignInOutcome> => {
      const given = await credential(ask);
      if (!given) {
        return 'cancelled';
      }
      if (!user?.is_anonymous) {
        await signIn(provider, given);
        return 'signedIn';
      }
      const { error } = await supabase.auth.linkIdentity({ provider, ...given });
      // A guest takes the identity's email when it links: one that another account has is refused
      // as taken, which to the person is the same as the identity belonging to that account.
      if (isAuthApiError(error) && error.code === 'email_exists') {
        throw new IdentityTaken(error.message);
      }
      if (error) {
        throw error;
      }
      return 'linked';
    },
  });
}

/** Logs in to the account of a provider's identity, as when it belongs to another account. */
export function useIdTokenSignIn(provider: IdTokenProvider, ask: AskProvider, where: string) {
  return useMutation({
    meta: { where },
    mutationFn: async (): Promise<SignInOutcome> => {
      const given = await credential(ask);
      if (!given) {
        return 'cancelled';
      }
      await signIn(provider, given);
      return 'signedIn';
    },
  });
}

// No captcha: Auth does not check one for an ID token, which the provider's signature and the nonce
// prove.
async function signIn(provider: IdTokenProvider, { token, nonce }: IdTokenCredential) {
  const { error } = await supabase.auth.signInWithIdToken({ provider, token, nonce });
  if (error) {
    throw error;
  }
}

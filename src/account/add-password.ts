// Adding a password to an account made with Apple or Google (ADR 0186), so that it can log in with
// its email address too, as on Android. Auth saves it at once in a session less than a day old;
// in an older one it first sends a code to the account's address, which saves it with the password.
import { isAuthApiError } from '@supabase/supabase-js';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { supabase } from '@/lib/supabase';
import { useIsAccount, useSessionUser } from '@/providers/session-provider';

const hasPasswordKey = (userId: string | undefined) => ['account', 'has-password', userId];

/**
 * Whether the signed-in account has a password, which Auth does not tell the app: undefined while
 * it is read, and for a guest.
 */
export function useHasPassword(): boolean | undefined {
  const isAccount = useIsAccount();
  const userId = useSessionUser()?.id;
  const { data } = useQuery({
    queryKey: hasPasswordKey(userId),
    queryFn: async () => {
      const { data: has, error } = await supabase.rpc('account_has_password');
      if (error) {
        throw error;
      }
      return has;
    },
    enabled: isAccount,
  });
  return data;
}

/** What saving the password did: saved it, or sent the code it needs first. */
export type AddPasswordOutcome = 'saved' | 'codeSent';

/**
 * Saves a password for the signed-in account. Without `nonce`, a session older than a day is asked
 * for a code, which this sends to the account's address; with the code as `nonce`, it is saved.
 */
export function useAddPassword() {
  const queryClient = useQueryClient();
  const userId = useSessionUser()?.id;
  return useMutation({
    meta: { where: 'Could not add a password' },
    mutationFn: async ({
      password,
      nonce,
    }: {
      password: string;
      nonce?: string;
    }): Promise<AddPasswordOutcome> => {
      const { error } = await supabase.auth.updateUser(nonce ? { password, nonce } : { password });
      if (isAuthApiError(error) && error.code === 'reauthentication_needed' && !nonce) {
        await sendCode();
        return 'codeSent';
      }
      if (error) {
        throw error;
      }
      return 'saved';
    },
    onSuccess: (outcome) => {
      if (outcome === 'saved') {
        queryClient.setQueryData(hasPasswordKey(userId), true);
      }
    },
  });
}

/** Sends the code to save a password with again. */
export function useResendPasswordCode() {
  return useMutation({
    meta: { where: 'Could not resend the code' },
    mutationFn: sendCode,
  });
}

async function sendCode() {
  const { error } = await supabase.auth.reauthenticate();
  if (error) {
    throw error;
  }
}

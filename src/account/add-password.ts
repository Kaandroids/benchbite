// Adding a password to an account made with Apple or Google (ADR 0186), so that it can log in with
// its email address too, as on Android. Auth saves it at once in a session less than a day old;
// in an older one it first sends a code to the account's address, which saves it with the password.
import { isAuthApiError } from '@supabase/supabase-js';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { supabase } from '@/lib/supabase';
import { useIsAccount, useSessionUser } from '@/providers/session-provider';

import { RESEND_SECONDS, savePassword } from './account';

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
      try {
        await savePassword(password, nonce);
        return 'saved';
      } catch (error) {
        if (isAuthApiError(error) && error.code === 'reauthentication_needed' && !nonce) {
          await sendCodeOnce();
          return 'codeSent';
        }
        throw error;
      }
    },
    onSuccess: async (outcome) => {
      if (outcome === 'saved') {
        // A read already running, as on coming back from the mail with the code, would answer no.
        await queryClient.cancelQueries({ queryKey: hasPasswordKey(userId) });
        queryClient.setQueryData(hasPasswordKey(userId), true);
      }
    },
  });
}

/** When this phone last had a code sent, in milliseconds. */
let codeSentAt = 0;

/**
 * Sends the code, unless Auth refuses another within its wait after one this phone had sent: that
 * one still works, as after going back from the code to change the password. The same refusal for
 * the project's emails of the hour, with no code sent, is an error.
 */
async function sendCodeOnce() {
  try {
    await sendCode();
  } catch (error) {
    const waiting = Date.now() - codeSentAt < RESEND_SECONDS * 1000;
    if (!(isAuthApiError(error) && error.code === 'over_email_send_rate_limit' && waiting)) {
      throw error;
    }
  }
}

/**
 * Whether the password was just added while this stayed open, as the settings do under the screen
 * that adds it: true once `hasPassword` turns from false to true.
 */
export function usePasswordJustAdded(hasPassword: boolean | undefined): boolean {
  const [seen, setSeen] = useState(hasPassword);
  const [added, setAdded] = useState(false);
  if (hasPassword !== seen) {
    setAdded(seen === false && hasPassword === true);
    setSeen(hasPassword);
  }
  return added;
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
  codeSentAt = Date.now();
}

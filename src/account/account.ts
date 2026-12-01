import {
  FunctionsFetchError,
  isAuthApiError,
  isAuthRetryableFetchError,
} from '@supabase/supabase-js';
import { useMutation } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { type AccountRefusal, TOO_MANY_EMAILS } from '@shared/account_refusals';

import { CaptchaError, captchaToken } from '@/captcha/captcha';
import { callFunction, type ExpectedRefusal, FunctionRefusal } from '@/lib/functions';
import { supabase } from '@/lib/supabase';
import { useSession, useSessionUser } from '@/providers/session-provider';

import { confirmWithApple } from './apple-confirm';
import { PASSWORD_LIMITS } from './passwords';

export type Credentials = { email: string; password: string };

/** The digits of the code sent by email, as `otp_length` in `supabase/config.toml`. */
export const CODE_LENGTH = 6;
/** How long before another code can be asked for, as `max_frequency` in `supabase/config.toml`. */
export const RESEND_SECONDS = 120;

/** A guest becoming an account, or a new user for someone without a session. */
export type NewAccountKind = 'guest' | 'new';

/** Where a form shows each reason: under the field it is about, or above the button. */
export function errorField(reason: AccountError): 'email' | 'password' | 'current' | null {
  switch (reason) {
    case 'wrongCurrentPassword':
      return 'current';
    case 'emailTaken':
    case 'invalidEmail':
      return 'email';
    case 'weakPassword':
    case 'passwordTooLong':
    case 'wrongPassword':
      return 'password';
    default:
      return null;
  }
}

/** Why creating an account or signing in failed, as far as the app tells the reasons apart. */
export type AccountError =
  | 'invalidCredentials'
  | 'emailNotConfirmed'
  | 'invalidCode'
  | 'appleRefused'
  | 'appleMismatch'
  | 'wrongCurrentPassword'
  | 'wrongPassword'
  | 'passwordRecentlyChanged'
  | 'tooManyTries'
  | 'tooManyCodes'
  | 'emailTaken'
  | 'identityTaken'
  | 'invalidEmail'
  | 'weakPassword'
  | 'passwordTooLong'
  | 'rateLimited'
  | 'codeWait'
  | 'offline'
  | 'captcha'
  | 'serverError'
  | 'unknown';

// The codes Supabase Auth answers with, by what they mean to the user.
const AUTH_ERRORS: Record<string, AccountError> = {
  invalid_credentials: 'invalidCredentials',
  email_not_confirmed: 'emailNotConfirmed',
  otp_expired: 'invalidCode',
  // A wrong or expired code to save a password with (ADR 0186).
  reauthentication_not_valid: 'invalidCode',
  email_exists: 'emailTaken',
  user_already_exists: 'emailTaken',
  // An Apple or Google ID a guest tried to link already belongs to another account (ADR 0184).
  identity_already_exists: 'identityTaken',
  email_address_invalid: 'invalidEmail',
  weak_password: 'weakPassword',
  over_request_rate_limit: 'rateLimited',
  // Another code within a minute of the last, as for a guest who corrects their address.
  over_email_send_rate_limit: 'codeWait',
  // A captcha token Turnstile gave but Auth did not accept, as one that expired (ADR 0171).
  captcha_failed: 'captcha',
};

// The errors the account's Edge Functions answer with (ADR 0095), by what they mean to the user.
const FUNCTION_ERRORS: Record<AccountRefusal, AccountError> = {
  method_not_allowed: 'unknown',
  unavailable: 'serverError',
  no_email: 'unknown',
  proof_required: 'unknown',
  wrong_code: 'invalidCode',
  code_expired: 'invalidCode',
  password_recently_changed: 'passwordRecentlyChanged',
  too_many_tries: 'tooManyTries',
  too_many_codes: 'tooManyTries',
  too_soon: 'codeWait',
  apple_refused: 'appleRefused',
  apple_mismatch: 'appleMismatch',
};

/** The current password given to change it was not the account's. */
class WrongCurrentPassword extends Error {
  /** A refusal the screen explains, which reportError() leaves out. */
  readonly expected = true;
}

/**
 * The Apple or Google ID a guest tried to link belongs to another account, or its email does
 * (ADR 0184): to the person both mean that account has it.
 */
export class IdentityTaken extends Error {
  /** A refusal the screen explains, which reportError() leaves out. */
  readonly expected = true;
}

/** The password given to confirm deleting the account was not its own. */
class WrongPassword extends Error {
  /** A refusal the screen explains, which reportError() leaves out. */
  readonly expected = true;
}

/**
 * A refusal of the account's functions that the screen explains, which reportError() leaves out: a
 * reason the screens have their own words for, or a session that ended (401). A server error is
 * none, nor a reason the screens only call unknown, which means the app asked wrongly.
 */
const explainedRefusal: ExpectedRefusal = (reason, status) => {
  const known = FUNCTION_ERRORS[reason as AccountRefusal];
  const explained = known !== undefined && known !== 'unknown' && known !== 'serverError';
  return status === 401 || (status < 500 && explained);
};

/** Calls an Edge Function of the account, throwing its reason when it refuses. */
const callAccountFunction = (name: string, body?: Record<string, unknown>) =>
  callFunction(name, body, explainedRefusal);

/** The reason a request to Supabase Auth or the account's Edge Functions failed. */
export function accountError(error: unknown): AccountError {
  if (error instanceof WrongCurrentPassword) {
    return 'wrongCurrentPassword';
  }
  if (error instanceof WrongPassword) {
    return 'wrongPassword';
  }
  if (error instanceof IdentityTaken) {
    return 'identityTaken';
  }
  if (error instanceof FunctionRefusal) {
    return (
      FUNCTION_ERRORS[error.reason as AccountRefusal] ??
      (error.status >= 500 ? 'serverError' : 'unknown')
    );
  }
  if (error instanceof FunctionsFetchError) {
    return 'offline';
  }
  if (error instanceof CaptchaError) {
    return 'captcha';
  }
  // supabase-js reports both a request that never got an answer (status 0) and a server error
  // (5xx) as retryable; only the first is about the connection.
  if (isAuthRetryableFetchError(error)) {
    return error.status === 0 ? 'offline' : 'serverError';
  }
  if (isAuthApiError(error) && error.code === 'validation_failed') {
    // One code for any input Auth refuses; only the message says which.
    return /email/i.test(error.message)
      ? 'invalidEmail'
      : /longer than/i.test(error.message)
        ? 'passwordTooLong'
        : 'unknown';
  }
  // The Send Email Hook's refusal past five codes a day (ADR 0179), which Auth hands on by its
  // message, with no code of its own.
  if (isAuthApiError(error) && error.status === 429 && error.message === TOO_MANY_EMAILS) {
    return 'tooManyCodes';
  }
  if (isAuthApiError(error) && error.code) {
    return AUTH_ERRORS[error.code] ?? 'unknown';
  }
  return 'unknown';
}

/** A request to Supabase as a form holds it, to start a new attempt of it. */
type Attempt = { isPending: boolean; reset: () => void };

/**
 * Sets a field's value as a new attempt, without the request's last error. Resetting a running
 * request would leave the screen without its answer.
 */
export function startingAgain(request: Attempt) {
  return (set: (value: string) => void) => (value: string) => {
    set(value);
    if (!request.isPending) {
      request.reset();
    }
  };
}

/** The message that says why a request to Supabase Auth or the account's Edge Functions failed. */
export function accountErrorMessage(t: TFunction, error: unknown): string {
  return t(`account.errors.${accountError(error)}`, PASSWORD_LIMITS);
}

/** The reason a request failed, with the message that says it. */
export function useAccountError(error: unknown) {
  const { t } = useTranslation();
  // A check the person closed is no failure to tell them of.
  return error && !(error instanceof CaptchaError && error.reason === 'cancelled')
    ? { reason: accountError(error), message: accountErrorMessage(t, error) }
    : { reason: null, message: null };
}

/**
 * Saves the signed-in user's password, with the code Auth sent for it in a session older than a day
 * (ADR 0186). Being the password already counts as saved: the person knows it, as after an answer
 * that got lost or a new password that is the current one.
 */
export async function savePassword(password: string, nonce?: string) {
  const { error } = await supabase.auth.updateUser(nonce ? { password, nonce } : { password });
  if (error && !(isAuthApiError(error) && error.code === 'same_password')) {
    throw error;
  }
}

/**
 * Whether the password is the signed-in account's, checked by signing in with it from the phone,
 * where Auth limits the tries by the phone's IP. The address is the one Auth has now: the session's
 * can be one changed since on another device, with which the right password would fail (#528).
 * After a right password, the session the sign-in replaced is signed out (ADR 0128).
 */
async function isAccountPassword(password: string): Promise<boolean> {
  const { data, error: readError } = await supabase.auth.getUser();
  if (readError) {
    throw readError;
  }
  const email = data.user.email;
  if (!email) {
    throw new Error('No account is signed in');
  }
  const previous = (await supabase.auth.getSession()).data.session?.access_token;
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
    options: { captchaToken: await captchaToken() },
  });
  if (isAuthApiError(error) && error.code === 'invalid_credentials') {
    return false;
  }
  if (error) {
    throw error;
  }
  signOutReplacedSession(previous);
  return true;
}

/**
 * Signs out on the server the session a sign-in replaced on the phone, which no device holds any
 * more (#532, ADR 0128). Despite `admin`, it needs no service role, only that session's token. It
 * is only tidying, so nothing waits for it and a failure is left.
 */
function signOutReplacedSession(accessToken: string | undefined) {
  if (!accessToken) return;
  void supabase.auth.admin.signOut(accessToken, 'local').catch(() => {});
}

const normalized = ({ email, password }: Credentials): Credentials => ({
  email: email.trim(),
  password,
});

/**
 * Starts an account and sends the code that confirms its email address, in the app's language
 * (ADR 0091). A guest's account is added to the guest user, so the id and all data stay the same
 * (ADR 0005), and the guest stays one until the code is confirmed. Auth takes their password only
 * after that, so `useConfirmAccount` sets it. Without a session, as after a guest session ended, a
 * new user is created instead. An account is refused: adding an email to it would replace its own.
 */
export function useCreateAccount() {
  const { i18n } = useTranslation();
  const user = useSessionUser();
  return useMutation({
    meta: { where: 'Could not create the account' },
    mutationFn: async (credentials: Credentials): Promise<NewAccountKind> => {
      if (user && !user.is_anonymous) {
        throw new Error('Signed in to an account already');
      }
      const { email, password } = normalized(credentials);
      const data = { locale: i18n.language };
      const { error } = user
        ? await supabase.auth.updateUser({ email, data })
        : await supabase.auth.signUp({
            email,
            password,
            options: { data, captchaToken: await captchaToken() },
          });
      if (error) {
        throw error;
      }
      return user ? 'guest' : 'new';
    },
  });
}

type ConfirmAccount = Credentials & { token: string; kind: NewAccountKind };

/**
 * Confirms a new account's email address with its code, then sets the password. A new user gave one
 * when signing up, but Auth keeps the first one given for an address nobody confirmed, which could
 * be someone else's (ADR 0091). The code can be used once, so a try after only the password failed
 * does not send it again, and `accepted` says that only the password is left.
 */
export function useConfirmAccount() {
  const [accepted, setAccepted] = useState(false);
  const mutation = useMutation({
    meta: { where: 'Could not confirm the account' },
    mutationFn: async ({ token, kind, ...credentials }: ConfirmAccount) => {
      const { email, password } = normalized(credentials);
      if (!accepted) {
        const { error } = await supabase.auth.verifyOtp({
          email,
          token,
          type: kind === 'guest' ? 'email_change' : 'signup',
        });
        if (error) {
          throw error;
        }
        setAccepted(true);
      }
      await savePassword(password);
    },
  });
  return { ...mutation, accepted };
}

/**
 * Sends a new account's code again. A guest's address is only pending, where `resend` does not find
 * it and answers as if it had sent the code, so a guest asks for the change again.
 */
export function useResendCode() {
  return useMutation({
    meta: { where: 'Could not resend the code' },
    mutationFn: async ({ kind, ...address }: { email: string; kind: NewAccountKind }) => {
      const email = address.email.trim();
      const { error } =
        kind === 'guest'
          ? await supabase.auth.updateUser({ email })
          : await supabase.auth.resend({
              email,
              type: 'signup',
              options: { captchaToken: await captchaToken() },
            });
      if (error) {
        throw error;
      }
    },
  });
}

/**
 * Sends a code to choose a new password with (ADR 0092). Auth answers the same for an address
 * without an account, so nobody learns which addresses have one.
 */
export function useSendResetCode() {
  return useMutation({
    meta: { where: 'Could not send the code to reset the password' },
    mutationFn: async ({ email }: { email: string }) => {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        captchaToken: await captchaToken(),
      });
      if (error) {
        throw error;
      }
    },
  });
}

/**
 * Signs in to an account with a reset code. Auth then reports a password recovery, and the app asks
 * for the new password before anything else (ADR 0092).
 */
export function useConfirmReset() {
  return useMutation({
    meta: { where: 'Could not confirm the code to reset the password' },
    mutationFn: async ({ email, token }: { email: string; token: string }) => {
      const { error } = await supabase.auth.verifyOtp({
        email: email.trim(),
        token,
        type: 'recovery',
      });
      if (error) {
        throw error;
      }
    },
  });
}

/** Saves the password chosen after a reset code, and lets the app go on. */
export function useSaveNewPassword() {
  const { passwordChosen } = useSession();
  return useMutation({
    meta: { where: 'Could not save the new password' },
    mutationFn: async (password: string) => {
      await savePassword(password);
    },
    onSuccess: passwordChosen,
  });
}

/**
 * Changes the signed-in account's password. The app checks the current one by signing in with it,
 * as Auth does not; Auth only refuses a session older than a day (ADR 0093).
 */
export function useChangePassword() {
  return useMutation({
    meta: { where: 'Could not change the password' },
    mutationFn: async ({ current, password }: { current: string; password: string }) => {
      if (!(await isAccountPassword(current))) {
        throw new WrongCurrentPassword();
      }
      await savePassword(password);
    },
  });
}

/**
 * Signs in to an account. A guest who signs in leaves their guest data behind for good, so the
 * screens warn about it first.
 */
export function useSignIn() {
  return useMutation({
    meta: { where: 'Could not log in' },
    mutationFn: async (credentials: Credentials) => {
      const { error } = await supabase.auth.signInWithPassword({
        ...normalized(credentials),
        options: { captchaToken: await captchaToken() },
      });
      if (error) {
        throw error;
      }
    },
  });
}

/** Signs the account out on this device; the app starts over as a new guest. */
export function useSignOut() {
  const { signOut } = useSession();
  return useMutation({
    meta: { where: 'Could not log out' },
    mutationFn: signOut,
  });
}

/** The ways the account signs in that Auth lists for it, such as email, apple and google. */
export function useProviders(): string[] {
  return (useSessionUser()?.app_metadata.providers as string[] | undefined) ?? [];
}

/**
 * What proves the owner of an account asks to delete it (ADR 0095): a code, the password, or, for
 * an account that signs in with Apple, Apple's confirmation, asked for here (ADR 0187). A guest
 * needs nothing.
 */
export type DeletionProof = { code: string } | { password: string } | 'apple';

/** Emails the account a code that confirms deleting it, in the app's language (ADR 0095). */
export function useSendDeletionCode() {
  const { i18n } = useTranslation();
  return useMutation({
    meta: { where: 'Could not send the code to delete the account' },
    mutationFn: () => callAccountFunction('send-deletion-code', { locale: i18n.language }),
  });
}

/**
 * Deletes the user on this device, guest or account, and all that is theirs (ADR 0087); the app
 * starts over as a new guest. An account brings a code from its email, or signs in with its
 * password just before, which delete-account takes as proof (ADR 0095, ADR 0127): Auth then limits
 * the tries by the phone's IP, not one all users share (#531).
 */
export function useDeleteAccount() {
  const { leaveDeletedUser } = useSession();
  return useMutation({
    meta: { where: 'Could not delete the account' },
    mutationFn: async (proof?: DeletionProof) => {
      if (proof === 'apple') {
        const apple = await confirmWithApple();
        // Closed Apple's sheet: nothing is deleted, and nothing to tell.
        if (!apple) {
          return;
        }
        await callAccountFunction('delete-account', { apple });
      } else if (proof && 'password' in proof) {
        if (!(await isAccountPassword(proof.password))) {
          throw new WrongPassword();
        }
        await callAccountFunction('delete-account', { signedIn: true });
      } else {
        await callAccountFunction('delete-account', proof);
      }
      await leaveDeletedUser();
    },
  });
}

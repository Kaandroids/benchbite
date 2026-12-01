import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type TextInputInstance, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { useTheme } from '@/theme';
import { LinkPrompt } from '@/components/ui/link-prompt';
import { Note } from '@/components/ui/note';
import { FormScreen } from '@/components/ui/form-screen';
import { TextLink } from '@/components/ui/text-link';

import { accountError, useAccountError, useResendCode, useSignIn } from './account';
import { useAppleSignIn } from './apple';
import { EmailField, PasswordField } from './account-fields';
import { ConfirmEmailScreen } from './confirm-email-screen';
import { ForgotPasswordScreen } from './forgot-password-screen';
import { type useIdTokenSignIn } from './id-token';
import { useGoogleSignIn } from './google';
import { ProviderSection } from './provider-section';

import { useCredentialsForm } from './use-credentials-form';

/** One provider's mutation, Apple's or Google's. */
type Provider = ReturnType<typeof useIdTokenSignIn>;

type LogInScreenProps = {
  onClose: () => void;
  /** Switches to creating an account. */
  onCreateAccount: () => void;
  /** Warns that the guest's data stays behind, for a guest who has some. */
  leavesGuestData: boolean;
};

/**
 * Logs in to an account. The app then starts again as that user, so this screen does not navigate
 * on success. An account whose email address was never confirmed goes on to its code, and a
 * forgotten password to a reset code.
 */
export function LogInScreen({ onClose, onCreateAccount, leavesGuestData }: LogInScreenProps) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const signIn = useSignIn();
  const resend = useResendCode();
  const { email, password, setEmail, setPassword, message } = useCredentialsForm(signIn);
  const [step, setStep] = useState<'confirm' | 'forgot' | null>(null);
  const passwordField = useRef<TextInputInstance>(null);
  // Logs in to the Apple or Google Account's account, a guest too, who leaves their data behind as
  // the note above says; keeping it is creating an account (ADR 0185).
  const apple = useAppleSignIn();
  const google = useGoogleSignIn();
  const appleError = useAccountError(apple.error);
  const googleError = useAccountError(google.error);
  const providerBusy = apple.isPending || google.isPending;
  const signInWith = (provider: Provider, other: Provider) => {
    other.reset();
    provider.mutate();
  };

  if (step === 'forgot') {
    return (
      <ForgotPasswordScreen
        email={email}
        leavesGuestData={leavesGuestData}
        onBack={() => setStep(null)}
      />
    );
  }
  if (step === 'confirm') {
    return (
      <ConfirmEmailScreen
        email={email}
        password={password}
        kind="new"
        onBack={() => setStep(null)}
      />
    );
  }

  const filled = email.trim() !== '' && password !== '';
  // The return key logs in when the button would: both fields filled, not already logging in.
  const canLogIn = filled && !signIn.isPending && !providerBusy;
  const logIn = () =>
    signIn.mutate(
      { email, password },
      {
        onError: (error) => {
          if (accountError(error) === 'emailNotConfirmed') {
            // Refused only within a minute of the last code, which then still works.
            resend.mutate({ email, kind: 'new' });
            setStep('confirm');
          }
        },
      },
    );

  return (
    <FormScreen
      title={t('account.logInTitle')}
      subtitle={t('account.logInSubtitle')}
      onBack={onClose}
      closes
      footer={
        <View style={{ gap: spacing.lg }}>
          {message ? <Note tone="danger">{message}</Note> : null}
          {appleError.message ? <Note tone="danger">{appleError.message}</Note> : null}
          {googleError.message ? <Note tone="danger">{googleError.message}</Note> : null}
          <Button
            label={t('account.logIn')}
            disabled={!filled || providerBusy}
            loading={signIn.isPending}
            onPress={logIn}
          />
          <LinkPrompt
            question={t('account.noAccount')}
            action={t('account.createOne')}
            onPress={onCreateAccount}
          />
        </View>
      }
    >
      {leavesGuestData ? <Note tone="warning">{t('account.guestDataStays')}</Note> : null}
      <EmailField
        value={email}
        onChange={setEmail}
        editable={!signIn.isPending}
        onNext={() => passwordField.current?.focus()}
      />
      <PasswordField
        ref={passwordField}
        value={password}
        onChange={setPassword}
        editable={!signIn.isPending}
        onSubmit={() => {
          if (canLogIn) {
            logIn();
          }
        }}
      />
      <TextLink
        label={t('account.forgotPassword')}
        align="end"
        size="regular"
        onPress={() => setStep('forgot')}
      />
      <ProviderSection
        type="signIn"
        onApple={() => signInWith(apple, google)}
        onGoogle={() => signInWith(google, apple)}
        busy={signIn.isPending || providerBusy}
      />
    </FormScreen>
  );
}

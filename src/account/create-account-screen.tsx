import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { Button } from '@/components/ui/button';
import { useTheme } from '@/theme';
import { LinkPrompt } from '@/components/ui/link-prompt';
import { Note } from '@/components/ui/note';
import { TextLink } from '@/components/ui/text-link';
import { FormScreen } from '@/components/ui/form-screen';

import { errorField, useAccountError, useCreateAccount, type NewAccountKind } from './account';
import { AccountReadyScreen } from './account-ready-screen';
import { useContinueWithApple } from './apple';
import { ConfirmEmailScreen } from './confirm-email-screen';
import { EmailField, PasswordField } from './account-fields';
import { useContinueWithGoogle } from './google';
import { IdentityTakenSheet } from './identity-taken-sheet';
import { type useContinueWithIdToken } from './id-token';
import { isPasswordValid } from './passwords';
import { ProviderSection } from './provider-section';
import { useCredentialsForm } from './use-credentials-form';

/** One provider's mutation, Apple's or Google's. */
type Provider = ReturnType<typeof useContinueWithIdToken>;

type CreateAccountScreenProps = {
  onClose: () => void;
  /** Switches to logging in, as for an email address that has an account. */
  onLogIn: () => void;
  /** After the account was created and its email address confirmed. */
  onCreated?: () => void;
};

/**
 * Creates an account with an email address and a password, confirmed by a code (ADR 0091), or
 * with Apple or Google (ADR 0184), which a guest links to keep their data.
 */
export function CreateAccountScreen({ onClose, onLogIn, onCreated }: CreateAccountScreenProps) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const create = useCreateAccount();
  const { email, password, setEmail, setPassword, reason, message } = useCredentialsForm(create);
  const field = reason ? errorField(reason) : null;
  const ready = email.trim() !== '' && isPasswordValid(password);
  const [step, setStep] = useState<
    { name: 'code'; kind: NewAccountKind } | { name: 'ready' } | null
  >(null);
  const apple = useContinueWithApple();
  const google = useContinueWithGoogle();
  const appleError = useAccountError(apple.error);
  const googleError = useAccountError(google.error);
  const providerBusy = apple.isPending || google.isPending;
  const busy = create.isPending || providerBusy;
  // An identity another account has: the sheet offers that account, so no note for it.
  const taken =
    appleError.reason === 'identityTaken'
      ? 'apple'
      : googleError.reason === 'identityTaken'
        ? 'google'
        : null;
  const providerError = [appleError, googleError].find(
    (error) => error.reason && error.reason !== 'identityTaken',
  );
  const continueWith = (provider: Provider, other: Provider) => {
    other.reset();
    provider.mutate(undefined, {
      // Signing in starts the app again as that user, so only a linked guest goes on here.
      onSuccess: (outcome) => {
        if (outcome === 'linked') {
          setStep({ name: 'ready' });
        }
      },
    });
  };

  if (step?.name === 'ready') {
    return <AccountReadyScreen onContinue={() => onCreated?.()} />;
  }
  if (step?.name === 'code') {
    return (
      <ConfirmEmailScreen
        email={email}
        password={password}
        kind={step.kind}
        onBack={() => setStep(null)}
        onConfirmed={() => setStep({ name: 'ready' })}
      />
    );
  }

  return (
    <FormScreen
      title={t('account.createTitle')}
      subtitle={t('account.createSubtitle')}
      onBack={onClose}
      closes
      footer={
        <View style={{ gap: spacing.lg }}>
          {reason && !field ? <Note tone="danger">{message ?? ''}</Note> : null}
          {providerError ? <Note tone="danger">{providerError.message ?? ''}</Note> : null}
          <Button
            label={t('account.create')}
            disabled={!ready || providerBusy}
            loading={create.isPending}
            onPress={() =>
              create.mutate(
                { email, password },
                { onSuccess: (kind) => setStep({ name: 'code', kind }) },
              )
            }
          />
          <LinkPrompt
            question={t('account.haveAccount')}
            action={t('account.logIn')}
            onPress={onLogIn}
          />
        </View>
      }
    >
      <EmailField
        value={email}
        onChange={setEmail}
        editable={!create.isPending}
        error={field === 'email' ? message : null}
        errorAction={
          reason === 'emailTaken' ? (
            <TextLink label={t('account.logInInstead')} align="start" onPress={onLogIn} />
          ) : null
        }
      />
      <PasswordField
        value={password}
        onChange={setPassword}
        editable={!create.isPending}
        error={field === 'password' ? message : null}
        isNew
      />
      <ProviderSection
        onApple={() => continueWith(apple, google)}
        onGoogle={() => continueWith(google, apple)}
        busy={busy}
      />
      {taken ? (
        <IdentityTakenSheet
          provider={taken}
          onClose={() => (taken === 'apple' ? apple : google).reset()}
        />
      ) : null}
    </FormScreen>
  );
}

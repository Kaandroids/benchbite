import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { Button } from '@/components/ui/button';
import { FormScreen } from '@/components/ui/form-screen';
import { Note } from '@/components/ui/note';
import { useUserEmail } from '@/providers/session-provider';
import { useTheme } from '@/theme';

import { CODE_LENGTH, errorField, useAccountError } from './account';
import { EmailField, PasswordField } from './account-fields';
import { useAddPassword, useResendPasswordCode } from './add-password';
import { CodeEntry, useCodeEntry } from './code-entry';
import { isPasswordValid } from './passwords';

/** The address Apple makes for someone who hides their own, which forwards to it. */
const APPLE_RELAY = '@privaterelay.appleid.com';

type AddPasswordScreenProps = {
  onBack: () => void;
  onAdded: () => void;
};

/**
 * Adds a password to an account made with Apple or Google (ADR 0186), for its own email address,
 * an Apple relay too, which it shows to log in with. A session older than a day first takes a code
 * sent to that address.
 */
export function AddPasswordScreen({ onBack, onAdded }: AddPasswordScreenProps) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const email = useUserEmail() ?? '';
  const add = useAddPassword();
  const [password, setPassword] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const { reason, message } = useAccountError(add.error);
  const field = reason ? errorField(reason) : null;

  if (codeSent) {
    return (
      <PasswordCodeScreen
        email={email}
        password={password}
        onBack={() => setCodeSent(false)}
        onAdded={onAdded}
      />
    );
  }

  const save = () =>
    add.mutate(
      { password },
      { onSuccess: (outcome) => (outcome === 'saved' ? onAdded() : setCodeSent(true)) },
    );

  return (
    <FormScreen
      title={t('account.addPassword.title')}
      subtitle={t('account.addPassword.subtitle')}
      onBack={onBack}
      footer={
        <View style={{ gap: spacing.lg }}>
          {message && field !== 'password' ? <Note tone="danger">{message}</Note> : null}
          <Button
            label={t('account.newPasswordSave')}
            disabled={!isPasswordValid(password)}
            loading={add.isPending}
            onPress={save}
          />
        </View>
      }
    >
      <View style={{ gap: spacing.md }}>
        <EmailField value={email} onChange={() => {}} editable={false} />
        {email.endsWith(APPLE_RELAY) ? (
          <Note tone="info">{t('account.addPassword.relay')}</Note>
        ) : null}
      </View>
      <PasswordField
        label={t('account.newPassword')}
        value={password}
        onChange={(value) => {
          setPassword(value);
          add.reset();
        }}
        editable={!add.isPending}
        error={field === 'password' ? message : null}
        isNew
      />
    </FormScreen>
  );
}

type PasswordCodeScreenProps = {
  email: string;
  password: string;
  onBack: () => void;
  onAdded: () => void;
};

/** Takes the code Auth sent to save the password with, in a session older than a day. */
function PasswordCodeScreen({ email, password, onBack, onAdded }: PasswordCodeScreenProps) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const entry = useCodeEntry({
    check: useAddPassword(),
    checkWith: (token) => ({ password, nonce: token }),
    onChecked: onAdded,
    resend: useResendPasswordCode(),
    resendWith: undefined,
  });

  return (
    <FormScreen
      title={t('account.confirmTitle')}
      subtitle={t('account.addPassword.codeSent', { email, length: CODE_LENGTH })}
      onBack={onBack}
      footer={
        <View style={{ gap: spacing.lg }}>
          {entry.message ? <Note tone="danger">{entry.message}</Note> : null}
          <Button
            label={t('account.newPasswordSave')}
            disabled={!entry.full}
            loading={entry.checking}
            onPress={entry.submit}
          />
        </View>
      }
    >
      <CodeEntry entry={entry} />
    </FormScreen>
  );
}

import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { Button } from '@/components/ui/button';
import { IconTile } from '@/components/ui/icon-tile';
import { Note } from '@/components/ui/note';
import { Sheet, SheetTitle } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { useTheme } from '@/theme';

import { accountErrorMessage } from './account';
import { useAppleSignIn } from './apple';
import { AppleButton } from './apple-button';
import { useGoogleSignIn } from './google';
import { GoogleButton } from './google-button';
import type { IdTokenProvider } from './id-token';

type IdentityTakenSheetProps = {
  /** Whose identity another account has. */
  provider: IdTokenProvider;
  onClose: () => void;
};

/**
 * A guest's Apple or Google Account, or its email, belongs to another account (ADR 0184): log in
 * to that account, leaving the guest's data on this phone behind, or stay a guest. Logging in
 * starts the app again as that user, so this sheet only closes by staying.
 */
export function IdentityTakenSheet({ provider, onClose }: IdentityTakenSheetProps) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const apple = useAppleSignIn();
  const google = useGoogleSignIn();
  const signIn = provider === 'apple' ? apple : google;
  const ProviderButton = provider === 'apple' ? AppleButton : GoogleButton;
  return (
    <Sheet onClose={signIn.isPending ? () => {} : onClose}>
      <IconTile name="account" size={56} color="warning" background="warningBackground" />
      <View style={{ gap: spacing.sm }}>
        <SheetTitle>
          {provider === 'apple'
            ? t('account.identityTaken.appleTitle')
            : t('account.identityTaken.googleTitle')}
        </SheetTitle>
        <Text color="textMuted">{t('account.identityTaken.body')}</Text>
      </View>
      {signIn.isError ? <Note tone="danger">{accountErrorMessage(t, signIn.error)}</Note> : null}
      <ProviderButton type="signIn" busy={signIn.isPending} onPress={() => signIn.mutate()} />
      <Button
        label={t('account.identityTaken.stayGuest')}
        variant="secondary"
        disabled={signIn.isPending}
        onPress={onClose}
      />
    </Sheet>
  );
}

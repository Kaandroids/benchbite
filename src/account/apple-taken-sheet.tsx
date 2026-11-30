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
import { AppleButton } from './apple-section';

type AppleTakenSheetProps = {
  onClose: () => void;
};

/**
 * A guest's Apple ID, or its email, belongs to another account (ADR 0184): log in to that account,
 * leaving the guest's data on this phone behind, or stay a guest. Logging in starts the app again
 * as that user, so this sheet only closes by staying.
 */
export function AppleTakenSheet({ onClose }: AppleTakenSheetProps) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const signIn = useAppleSignIn();
  return (
    <Sheet onClose={signIn.isPending ? () => {} : onClose}>
      <IconTile name="account" size={56} color="warning" background="warningBackground" />
      <View style={{ gap: spacing.sm }}>
        <SheetTitle>{t('account.appleTaken.title')}</SheetTitle>
        <Text color="textMuted">{t('account.appleTaken.body')}</Text>
      </View>
      {signIn.isError ? <Note tone="danger">{accountErrorMessage(t, signIn.error)}</Note> : null}
      <AppleButton type="signIn" busy={signIn.isPending} onPress={() => signIn.mutate()} />
      <Button
        label={t('account.appleTaken.stayGuest')}
        variant="secondary"
        disabled={signIn.isPending}
        onPress={onClose}
      />
    </Sheet>
  );
}

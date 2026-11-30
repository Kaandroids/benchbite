import * as AppleAuthentication from 'expo-apple-authentication';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { IconTile } from '@/components/ui/icon-tile';
import { Note } from '@/components/ui/note';
import { Sheet, SheetTitle } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { useTheme } from '@/theme';

import { accountErrorMessage } from './account';
import { useAppleSignIn } from './apple';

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
  const { radii, spacing } = useTheme();
  const signIn = useAppleSignIn();
  return (
    <Sheet onClose={signIn.isPending ? () => {} : onClose}>
      <IconTile name="account" size={56} color="warning" background="warningBackground" />
      <View style={{ gap: spacing.sm }}>
        <SheetTitle>{t('account.appleTaken.title')}</SheetTitle>
        <Text color="textMuted">{t('account.appleTaken.body')}</Text>
      </View>
      {signIn.isError ? <Note tone="danger">{accountErrorMessage(t, signIn.error)}</Note> : null}
      <View
        pointerEvents={signIn.isPending ? 'none' : 'auto'}
        accessibilityState={{ disabled: signIn.isPending, busy: signIn.isPending }}
        style={{ opacity: signIn.isPending ? 0.5 : 1 }}
      >
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
          buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
          cornerRadius={radii.lg}
          onPress={() => signIn.mutate()}
          style={styles.button}
        />
      </View>
      <Button
        label={t('account.appleTaken.stayGuest')}
        variant="secondary"
        disabled={signIn.isPending}
        onPress={onClose}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  button: {
    width: '100%',
    height: 52,
  },
});

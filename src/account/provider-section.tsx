import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/text';
import { useTheme } from '@/theme';

import { useAppleAvailable } from './apple';
import { AppleButton } from './apple-button';
import { useGoogleAvailable } from './google';
import { GoogleButton } from './google-button';

type ProviderSectionProps = {
  onApple: () => void;
  onGoogle: () => void;
  /** While a request is running: the buttons are dimmed and do nothing. */
  busy: boolean;
  /** "Continue with …" to create an account, "Sign in with …" to log in. */
  type?: 'continue' | 'signIn';
};

/**
 * Under an email form (the approved mock-up, ADR 0184): "or", then Apple's button, then Google's,
 * each only where it can be offered: Apple on iOS, Google in a build with its client ids. Nothing
 * when neither can.
 */
export function ProviderSection({
  onApple,
  onGoogle,
  busy,
  type = 'continue',
}: ProviderSectionProps) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const apple = useAppleAvailable();
  const google = useGoogleAvailable();
  if (!apple && !google) {
    return null;
  }
  return (
    <View style={{ gap: spacing.lg, marginTop: spacing.sm }}>
      <View style={[styles.or, { gap: spacing.md }]}>
        <View style={[styles.line, { backgroundColor: colors.border }]} />
        <Text variant="captionStrong" color="textMuted">
          {t('account.or')}
        </Text>
        <View style={[styles.line, { backgroundColor: colors.border }]} />
      </View>
      <View style={{ gap: spacing.md }}>
        {apple ? <AppleButton type={type} busy={busy} onPress={onApple} /> : null}
        {google ? <GoogleButton type={type} busy={busy} onPress={onGoogle} /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  or: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  line: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
});

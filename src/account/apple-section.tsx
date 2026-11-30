import * as AppleAuthentication from 'expo-apple-authentication';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/text';
import { useTheme } from '@/theme';

import { useAppleAvailable } from './apple';

/** Apple's button is drawn by the system; it needs a height of its own. */
const BUTTON_HEIGHT = 52;

type AppleSectionProps = {
  onPress: () => void;
  /** While a request is running: the button is dimmed and does nothing. */
  busy: boolean;
  /** "Continue with Apple" to create an account, "Sign in with Apple" to log in. */
  type?: 'continue' | 'signIn';
};

/**
 * Under an email form (the approved mock-up, ADR 0184): "or", then Apple's own button, which its
 * rules ask to be drawn as it is. Nothing where Sign in with Apple is not available, as on
 * Android.
 */
export function AppleSection({ onPress, busy, type = 'continue' }: AppleSectionProps) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const available = useAppleAvailable();
  if (!available) {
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
      <AppleButton type={type} busy={busy} onPress={onPress} />
    </View>
  );
}

/**
 * Apple's own button, drawn by the system as its rules ask; dimmed and doing nothing while
 * `busy`.
 */
export function AppleButton({ onPress, busy, type = 'continue' }: AppleSectionProps) {
  const { radii } = useTheme();
  return (
    <View
      pointerEvents={busy ? 'none' : 'auto'}
      accessibilityState={{ disabled: busy, busy }}
      style={{ opacity: busy ? 0.5 : 1 }}
    >
      <AppleAuthentication.AppleAuthenticationButton
        buttonType={
          type === 'signIn'
            ? AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN
            : AppleAuthentication.AppleAuthenticationButtonType.CONTINUE
        }
        buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
        cornerRadius={radii.lg}
        onPress={onPress}
        style={styles.button}
      />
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
  button: {
    width: '100%',
    height: BUTTON_HEIGHT,
  },
});

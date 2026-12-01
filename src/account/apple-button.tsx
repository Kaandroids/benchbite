import * as AppleAuthentication from 'expo-apple-authentication';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { RaisedPressable } from '@/components/ui/raised-pressable';
import { Text } from '@/components/ui/text';
import { useTheme } from '@/theme';

import { PROVIDER_BUTTON_HEIGHT, type ProviderButtonProps } from './provider-button';

/**
 * Apple's own button, drawn by the system as its rules ask; dimmed and doing nothing while
 * `busy`.
 */
export function AppleButton({ onPress, busy, type = 'continue' }: ProviderButtonProps) {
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

/**
 * Confirms deleting with Apple (ADR 0187), which Apple's own button has no words for: Apple's logo
 * on the colour of text, black in the light theme and white in the dark, as Apple's buttons are,
 * at the height of the sign-in buttons.
 */
export function ConfirmWithAppleButton({ busy, onPress }: Omit<ProviderButtonProps, 'type'>) {
  const { t } = useTranslation();
  const { colors, radii, spacing } = useTheme();
  const label = t('account.delete.confirmWithApple');
  return (
    <RaisedPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: busy, busy }}
      disabled={busy}
      onPress={onPress}
      haptic="impact"
      borderRadius={radii.lg}
      style={{ opacity: busy ? 0.5 : 1 }}
      faceStyle={[styles.face, { gap: spacing.sm, backgroundColor: colors.text }]}
    >
      <Icon name="apple" size={20} color="background" />
      <Text variant="button" color="background" numberOfLines={1}>
        {label}
      </Text>
    </RaisedPressable>
  );
}

const styles = StyleSheet.create({
  face: {
    height: PROVIDER_BUTTON_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  button: {
    width: '100%',
    height: PROVIDER_BUTTON_HEIGHT,
  },
});

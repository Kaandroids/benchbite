import * as AppleAuthentication from 'expo-apple-authentication';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme';

/** Apple's button is drawn by the system; it needs a height of its own. */
export const PROVIDER_BUTTON_HEIGHT = 52;

export type ProviderButtonProps = {
  onPress: () => void;
  /** While a request is running: the button is dimmed and does nothing. */
  busy: boolean;
  /** "Continue with …" to create an account, "Sign in with …" to log in. */
  type?: 'continue' | 'signIn';
};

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

const styles = StyleSheet.create({
  button: {
    width: '100%',
    height: PROVIDER_BUTTON_HEIGHT,
  },
});

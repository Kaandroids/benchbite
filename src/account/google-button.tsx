import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { RaisedPressable } from '@/components/ui/raised-pressable';
import { Text } from '@/components/ui/text';
import { useTheme } from '@/theme';

import { PROVIDER_BUTTON_HEIGHT, type ProviderButtonProps } from './provider-button';

/** Google's "G" in its four colours, which its branding rules ask to be shown unchanged. */
function GoogleLogo() {
  return (
    <Svg width={20} height={20} viewBox="0 0 48 48" accessible={false}>
      <Path
        fill="#EA4335"
        d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z"
      />
      <Path
        fill="#4285F4"
        d="M46.1 24.6c0-1.6-.1-3.1-.4-4.6H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.8c4.3-4 6.9-9.9 6.9-17.1z"
      />
      <Path
        fill="#FBBC05"
        d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z"
      />
      <Path
        fill="#34A853"
        d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.8c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z"
      />
    </Svg>
  );
}

/**
 * Google's button as its branding rules draw it: the "G" and "Continue with Google" or "Sign in
 * with Google" on a light or dark surface with a border, the height of Apple's beside it.
 */
export function GoogleButton({ onPress, busy, type = 'continue' }: ProviderButtonProps) {
  const { t } = useTranslation();
  const { colors, radii, spacing } = useTheme();
  const label = type === 'signIn' ? t('account.google.signIn') : t('account.google.continue');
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
      faceStyle={[
        styles.face,
        { gap: spacing.sm, backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <GoogleLogo />
      <Text variant="button" numberOfLines={1}>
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
    borderWidth: 1.5,
  },
});

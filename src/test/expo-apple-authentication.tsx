// A stand-in for expo-apple-authentication, whose native module tests do not have: Sign in with
// Apple is available, the button is a plain one named as Apple's is, and the sheet is a mock to
// answer in each test.
import { Pressable } from 'react-native';

export const AppleAuthenticationButtonType = { SIGN_IN: 0, CONTINUE: 1, SIGN_UP: 2 };
export const AppleAuthenticationButtonStyle = { WHITE: 0, WHITE_OUTLINE: 1, BLACK: 2 };
export const AppleAuthenticationScope = { FULL_NAME: 0, EMAIL: 1 };

export const isAvailableAsync = jest.fn(() => Promise.resolve(true));
export const signInAsync = jest.fn();

export function AppleAuthenticationButton({
  buttonType,
  onPress,
}: {
  buttonType: number;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        buttonType === AppleAuthenticationButtonType.SIGN_IN
          ? 'Sign in with Apple'
          : 'Continue with Apple'
      }
      onPress={onPress}
    />
  );
}

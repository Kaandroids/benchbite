/** Apple's button is drawn by the system and needs a set height; Google's matches it. */
export const PROVIDER_BUTTON_HEIGHT = 52;

/** What the button of a provider to sign in with takes. */
export type ProviderButtonProps = {
  onPress: () => void;
  /** While a request is running: the button is dimmed and does nothing. */
  busy: boolean;
  /** "Continue with …" to create an account, "Sign in with …" to log in. */
  type?: 'continue' | 'signIn';
};

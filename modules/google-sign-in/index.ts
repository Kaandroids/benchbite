// Sign in with Google (ADR 0185): Google's own sign-in on each system, Credential Manager on
// Android and the Google Sign-In SDK on iOS, which give an ID token carrying the nonce they are given.
// Without the native module, as in a build from before it, there is no Google sign-in.
import { requireOptionalNativeModule } from 'expo';

type GoogleSignInModule = {
  /** Whether the build has Google's client ids, which the app's config gives it. */
  isConfigured(): boolean;
  /**
   * Asks Google who the person is: their ID token, with `nonce` in it as given, or null when they
   * closed Google's sheet.
   */
  signIn(nonce: string): Promise<string | null>;
};

export const NativeGoogleSignIn = requireOptionalNativeModule<GoogleSignInModule>('GoogleSignIn');

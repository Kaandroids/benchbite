// A stand-in for the app's Google sign-in module, whose native side tests do not have: the build
// has Google's client ids, and the sheet is a mock to answer in each test.
export const NativeGoogleSignIn = {
  isConfigured: jest.fn(() => true),
  signIn: jest.fn<Promise<string | null>, [string]>(),
};

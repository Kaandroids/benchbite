import { NativeGoogleSignIn } from '@/modules/google-sign-in';
import { act, renderHook } from '@/test/render';

import { useContinueWithGoogle, useGoogleAvailable } from './google';
import { useContinueWithIdToken } from './id-token';

jest.mock('@/modules/google-sign-in', () => ({
  NativeGoogleSignIn: { isConfigured: jest.fn(), signIn: jest.fn() },
}));
// What is done with the token is id-token's, tested there: here, only how Google is asked.
jest.mock('./id-token', () => ({ useContinueWithIdToken: jest.fn(), useIdTokenSignIn: jest.fn() }));

const native = jest.mocked(NativeGoogleSignIn!);

beforeEach(() => {
  jest.clearAllMocks();
});

describe('useGoogleAvailable', () => {
  it('offers Google in a build with its client ids', async () => {
    native.isConfigured.mockReturnValue(true);
    const { result } = await renderHook(useGoogleAvailable);
    expect(result.current).toBe(true);
  });

  it('does not offer Google without them', async () => {
    native.isConfigured.mockReturnValue(false);
    const { result } = await renderHook(useGoogleAvailable);
    expect(result.current).toBe(false);
  });
});

describe('asking Google', () => {
  it("gives Google the nonce's hash, and gives back its token or nothing", async () => {
    await renderHook(useContinueWithGoogle);
    const [provider, ask] = jest.mocked(useContinueWithIdToken).mock.calls[0]!;
    expect(provider).toBe('google');
    native.signIn.mockResolvedValueOnce('google-id-token').mockResolvedValueOnce(null);
    await act(async () => {
      expect(await ask('hashed-nonce')).toBe('google-id-token');
      expect(await ask('hashed-nonce')).toBeNull();
    });
    expect(native.signIn).toHaveBeenCalledWith('hashed-nonce');
  });
});

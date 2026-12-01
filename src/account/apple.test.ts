import * as AppleAuthentication from 'expo-apple-authentication';

import { act, renderHook } from '@/test/render';

import { useContinueWithApple } from './apple';
import { useContinueWithIdToken } from './id-token';

jest.mock('expo-apple-authentication', () => ({
  isAvailableAsync: jest.fn(),
  signInAsync: jest.fn(),
  AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
}));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/providers/session-provider', () => ({ useSessionUser: jest.fn() }));
// What is done with the token is id-token's, tested there: here, only how Apple is asked.
jest.mock('./id-token', () => ({ useContinueWithIdToken: jest.fn(), useIdTokenSignIn: jest.fn() }));

/** Asks Apple as continuing with Apple does, with the nonce's hash. */
async function askApple(): Promise<unknown> {
  await renderHook(useContinueWithApple);
  const [provider, ask] = jest.mocked(useContinueWithIdToken).mock.calls[0]!;
  expect(provider).toBe('apple');
  let given: unknown;
  await act(async () => {
    given = await ask('hashed-nonce').catch((error: unknown) => error);
  });
  return given;
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('asking Apple', () => {
  it("gives Apple the nonce's hash and asks only for the email", async () => {
    jest
      .mocked(AppleAuthentication.signInAsync)
      .mockResolvedValue({ identityToken: 'apple-id-token' } as never);
    expect(await askApple()).toBe('apple-id-token');
    expect(AppleAuthentication.signInAsync).toHaveBeenCalledWith({
      nonce: 'hashed-nonce',
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL],
    });
  });

  it('gives nothing when the person closes Apple’s sheet', async () => {
    jest
      .mocked(AppleAuthentication.signInAsync)
      .mockRejectedValue(Object.assign(new Error('canceled'), { code: 'ERR_REQUEST_CANCELED' }));
    expect(await askApple()).toBeNull();
  });

  it('fails when Apple gives no identity token', async () => {
    jest
      .mocked(AppleAuthentication.signInAsync)
      .mockResolvedValue({ identityToken: null } as never);
    expect(await askApple()).toEqual(new Error('Apple gave no identity token'));
  });
});

import * as AppleAuthentication from 'expo-apple-authentication';
import { digestStringAsync, randomUUID } from 'expo-crypto';

import { supabase } from '@/lib/supabase';
import { useSession } from '@/providers/session-provider';
import { sessionValue } from '@/test/context-mocks';
import { act, renderHook } from '@/test/render';

import { accountError } from './account';
import { useAppleSignIn, useContinueWithApple } from './apple';

jest.mock('expo-apple-authentication', () => ({
  isAvailableAsync: jest.fn(),
  signInAsync: jest.fn(),
  AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
}));
jest.mock('expo-crypto', () => ({
  randomUUID: jest.fn(),
  digestStringAsync: jest.fn(),
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
}));
jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { linkIdentity: jest.fn(), signInWithIdToken: jest.fn() },
  },
}));
// useSessionUser reads the mocked session, as the real one does.
jest.mock('@/providers/session-provider', () => {
  const useSession = jest.fn();
  return {
    useSession,
    useSessionUser: () => {
      const state = useSession();
      return state.status === 'ready' ? state.session.user : null;
    },
  };
});

const auth = jest.mocked(supabase.auth);

/** What a mutation settled with, once all it set off has run. */
async function settle(mutate: () => Promise<unknown>): Promise<unknown> {
  let settled: unknown;
  await act(async () => {
    settled = await mutate().catch((error: unknown) => error);
  });
  return settled;
}
const CREDENTIAL = { token: 'apple-id-token', nonce: 'raw-nonce' };

function signedIn(as: 'guest' | 'account' | 'nobody') {
  jest
    .mocked(useSession)
    .mockReturnValue(
      as === 'nobody'
        ? sessionValue({ status: 'loading' })
        : sessionValue('user-1', { isAnonymous: as === 'guest' }),
    );
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(randomUUID).mockReturnValue('raw-nonce');
  jest.mocked(digestStringAsync).mockResolvedValue('hashed-nonce');
  jest
    .mocked(AppleAuthentication.signInAsync)
    .mockResolvedValue({ identityToken: 'apple-id-token' } as never);
  auth.linkIdentity.mockResolvedValue({ data: {}, error: null } as never);
  auth.signInWithIdToken.mockResolvedValue({ data: {}, error: null } as never);
});

describe('useContinueWithApple', () => {
  it("gives Apple the nonce's hash and Supabase the nonce itself", async () => {
    signedIn('nobody');
    const { result } = await renderHook(useContinueWithApple);
    await settle(result.current.mutateAsync);
    expect(AppleAuthentication.signInAsync).toHaveBeenCalledWith({
      nonce: 'hashed-nonce',
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL],
    });
    // No captcha: Auth does not check one for an ID token.
    expect(auth.signInWithIdToken).toHaveBeenCalledWith({ provider: 'apple', ...CREDENTIAL });
  });

  it('links the Apple ID to a guest, who keeps their id and data', async () => {
    signedIn('guest');
    const { result } = await renderHook(useContinueWithApple);
    expect(await settle(result.current.mutateAsync)).toBe('linked');
    expect(auth.linkIdentity).toHaveBeenCalledWith({ provider: 'apple', ...CREDENTIAL });
    expect(auth.signInWithIdToken).not.toHaveBeenCalled();
  });

  it('signs in someone without a session', async () => {
    signedIn('nobody');
    const { result } = await renderHook(useContinueWithApple);
    expect(await settle(result.current.mutateAsync)).toBe('signedIn');
    expect(auth.linkIdentity).not.toHaveBeenCalled();
  });

  it('does nothing when the person closes Apple’s sheet', async () => {
    signedIn('guest');
    jest
      .mocked(AppleAuthentication.signInAsync)
      .mockRejectedValue(Object.assign(new Error('canceled'), { code: 'ERR_REQUEST_CANCELED' }));
    const { result } = await renderHook(useContinueWithApple);
    expect(await settle(result.current.mutateAsync)).toBe('cancelled');
    expect(auth.linkIdentity).not.toHaveBeenCalled();
  });

  it('says when the Apple ID already belongs to another account', async () => {
    signedIn('guest');
    const { AuthApiError } = jest.requireActual('@supabase/supabase-js');
    auth.linkIdentity.mockResolvedValue({
      data: {},
      error: new AuthApiError('Identity is already linked', 422, 'identity_already_exists'),
    } as never);
    const { result } = await renderHook(useContinueWithApple);
    expect(accountError(await settle(result.current.mutateAsync))).toBe('identityTaken');
  });

  it('takes an Apple email another account has as that account having the Apple ID', async () => {
    signedIn('guest');
    const { AuthApiError } = jest.requireActual('@supabase/supabase-js');
    auth.linkIdentity.mockResolvedValue({
      data: {},
      error: new AuthApiError(
        'A user with this email address has already been registered',
        400,
        'email_exists',
      ),
    } as never);
    const { result } = await renderHook(useContinueWithApple);
    expect(accountError(await settle(result.current.mutateAsync))).toBe('identityTaken');
  });

  it('signs an account in again, as logging in with an email does', async () => {
    signedIn('account');
    const { result } = await renderHook(useContinueWithApple);
    expect(await settle(result.current.mutateAsync)).toBe('signedIn');
    expect(auth.linkIdentity).not.toHaveBeenCalled();
  });

  it('fails when Apple gives no identity token', async () => {
    signedIn('guest');
    jest
      .mocked(AppleAuthentication.signInAsync)
      .mockResolvedValue({ identityToken: null } as never);
    const { result } = await renderHook(useContinueWithApple);
    expect(await settle(result.current.mutateAsync)).toEqual(
      new Error('Apple gave no identity token'),
    );
  });
});

describe('useAppleSignIn', () => {
  it('signs in to the account of the Apple ID, even as a guest', async () => {
    signedIn('guest');
    const { result } = await renderHook(useAppleSignIn);
    expect(await settle(result.current.mutateAsync)).toBe('signedIn');
    expect(auth.signInWithIdToken).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'apple', ...CREDENTIAL }),
    );
    expect(auth.linkIdentity).not.toHaveBeenCalled();
  });
});

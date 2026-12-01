import { digestStringAsync, randomUUID } from 'expo-crypto';

import { supabase } from '@/lib/supabase';
import { useSession } from '@/providers/session-provider';
import { sessionValue } from '@/test/context-mocks';
import { act, renderHook } from '@/test/render';

import { accountError } from './account';
import { useContinueWithIdToken, useIdTokenSignIn } from './id-token';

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
const CREDENTIAL = { token: 'google-id-token', nonce: 'raw-nonce' };

/** The provider's sheet, which gives a token for the nonce's hash, or null when closed. */
const ask = jest.fn<Promise<string | null>, [string]>();
const useContinue = () => useContinueWithIdToken('google', ask, 'Could not continue with Google');
const useSignIn = () => useIdTokenSignIn('google', ask, 'Could not log in with Google');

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
  ask.mockResolvedValue('google-id-token');
  auth.linkIdentity.mockResolvedValue({ data: {}, error: null } as never);
  auth.signInWithIdToken.mockResolvedValue({ data: {}, error: null } as never);
});

describe('useContinueWithIdToken', () => {
  it("gives the provider the nonce's hash and Supabase the nonce itself", async () => {
    signedIn('nobody');
    const { result } = await renderHook(useContinue);
    await settle(result.current.mutateAsync);
    expect(ask).toHaveBeenCalledWith('hashed-nonce');
    // No captcha: Auth does not check one for an ID token.
    expect(auth.signInWithIdToken).toHaveBeenCalledWith({ provider: 'google', ...CREDENTIAL });
  });

  it('links the identity to a guest, who keeps their id and data', async () => {
    signedIn('guest');
    const { result } = await renderHook(useContinue);
    expect(await settle(result.current.mutateAsync)).toBe('linked');
    expect(auth.linkIdentity).toHaveBeenCalledWith({ provider: 'google', ...CREDENTIAL });
    expect(auth.signInWithIdToken).not.toHaveBeenCalled();
  });

  it('signs in someone without a session', async () => {
    signedIn('nobody');
    const { result } = await renderHook(useContinue);
    expect(await settle(result.current.mutateAsync)).toBe('signedIn');
    expect(auth.linkIdentity).not.toHaveBeenCalled();
  });

  it('does nothing when the person closes the sheet', async () => {
    signedIn('guest');
    ask.mockResolvedValue(null);
    const { result } = await renderHook(useContinue);
    expect(await settle(result.current.mutateAsync)).toBe('cancelled');
    expect(auth.linkIdentity).not.toHaveBeenCalled();
  });

  it('says when the identity already belongs to another account', async () => {
    signedIn('guest');
    const { AuthApiError } = jest.requireActual('@supabase/supabase-js');
    auth.linkIdentity.mockResolvedValue({
      data: {},
      error: new AuthApiError('Identity is already linked', 422, 'identity_already_exists'),
    } as never);
    const { result } = await renderHook(useContinue);
    expect(accountError(await settle(result.current.mutateAsync))).toBe('identityTaken');
  });

  it('takes an email another account has as that account having the identity', async () => {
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
    const { result } = await renderHook(useContinue);
    expect(accountError(await settle(result.current.mutateAsync))).toBe('identityTaken');
  });

  it('signs an account in again, as logging in with an email does', async () => {
    signedIn('account');
    const { result } = await renderHook(useContinue);
    expect(await settle(result.current.mutateAsync)).toBe('signedIn');
    expect(auth.linkIdentity).not.toHaveBeenCalled();
  });
});

describe('useIdTokenSignIn', () => {
  it('signs in to the account of the identity, even as a guest', async () => {
    signedIn('guest');
    const { result } = await renderHook(useSignIn);
    expect(await settle(result.current.mutateAsync)).toBe('signedIn');
    expect(auth.signInWithIdToken).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'google', ...CREDENTIAL }),
    );
    expect(auth.linkIdentity).not.toHaveBeenCalled();
  });
});

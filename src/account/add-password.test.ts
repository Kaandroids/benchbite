import { AuthApiError } from '@supabase/supabase-js';

import { supabase } from '@/lib/supabase';
import { useIsAccount, useSessionUser } from '@/providers/session-provider';
import { act, createTestQueryClient, renderHook, waitFor } from '@/test/render';

import { useAddPassword, useHasPassword } from './add-password';

jest.mock('@/lib/supabase', () => ({
  supabase: { rpc: jest.fn(), auth: { updateUser: jest.fn(), reauthenticate: jest.fn() } },
}));
jest.mock('@/providers/session-provider', () => ({
  useIsAccount: jest.fn(),
  useSessionUser: jest.fn(),
}));

const auth = jest.mocked(supabase.auth);
const refused = (code: string) => ({ data: {}, error: new AuthApiError(code, 400, code) }) as never;

/** The two hooks over one cache, as the settings and the screen share it. */
const useBoth = () => ({ has: useHasPassword(), add: useAddPassword() });

/** What saving settled with, once all it set off has run. */
async function add(result: { current: ReturnType<typeof useBoth> }, nonce?: string) {
  let settled: unknown;
  await act(async () => {
    settled = await result.current.add
      .mutateAsync({ password: 'benchbite1', nonce })
      .catch((error: unknown) => error);
  });
  return settled;
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useIsAccount).mockReturnValue(true);
  jest.mocked(useSessionUser).mockReturnValue({ id: 'user-1' } as never);
  jest.mocked(supabase.rpc).mockResolvedValue({ data: false, error: null } as never);
  auth.updateUser.mockResolvedValue({ data: {}, error: null } as never);
  auth.reauthenticate.mockResolvedValue({ data: {}, error: null } as never);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('useHasPassword', () => {
  it('asks the database whether the account has a password', async () => {
    const { result } = await renderHook(useHasPassword);
    await waitFor(() => expect(result.current).toBe(false));
    expect(supabase.rpc).toHaveBeenCalledWith('account_has_password');
  });

  it('asks nothing for a guest', async () => {
    jest.mocked(useIsAccount).mockReturnValue(false);
    const { result } = await renderHook(useHasPassword);
    expect(result.current).toBeUndefined();
    expect(supabase.rpc).not.toHaveBeenCalled();
  });
});

describe('useAddPassword', () => {
  it('marks the account as having a password once it is saved', async () => {
    const { result } = await renderHook(useBoth);
    await waitFor(() => expect(result.current.has).toBe(false));
    expect(await add(result)).toBe('saved');
    await waitFor(() => expect(result.current.has).toBe(true));
  });

  it('sends the code in an older session, and leaves the account without a password', async () => {
    auth.updateUser.mockResolvedValueOnce(refused('reauthentication_needed'));
    const queryClient = createTestQueryClient();
    const { result } = await renderHook(useBoth, { queryClient });
    await waitFor(() => expect(result.current.has).toBe(false));
    expect(await add(result)).toBe('codeSent');
    expect(auth.reauthenticate).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryData(['account', 'has-password', 'user-1'])).toBe(false);
  });

  it('goes on to the code sent a moment ago, which still works, when Auth will not send another', async () => {
    auth.updateUser
      .mockResolvedValueOnce(refused('reauthentication_needed'))
      .mockResolvedValueOnce(refused('reauthentication_needed'));
    const { result } = await renderHook(useBoth);
    expect(await add(result)).toBe('codeSent');
    auth.reauthenticate.mockResolvedValueOnce(refused('over_email_send_rate_limit'));
    expect(await add(result)).toBe('codeSent');
  });

  it('says so when Auth sends no code for the emails of the hour', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 10 * 60 * 1000);
    auth.updateUser.mockResolvedValueOnce(refused('reauthentication_needed'));
    auth.reauthenticate.mockResolvedValueOnce(refused('over_email_send_rate_limit'));
    const { result } = await renderHook(useBoth);
    expect(await add(result)).toBeInstanceOf(AuthApiError);
  });

  it('takes the password it already has as saved, as after an answer that got lost', async () => {
    auth.updateUser.mockResolvedValueOnce(refused('same_password'));
    const { result } = await renderHook(useBoth);
    expect(await add(result, '486935')).toBe('saved');
    expect(auth.updateUser).toHaveBeenCalledWith({ password: 'benchbite1', nonce: '486935' });
  });

  it('fails with a wrong code, without sending another', async () => {
    auth.updateUser.mockResolvedValueOnce(refused('reauthentication_not_valid'));
    const { result } = await renderHook(useBoth);
    expect(await add(result, '000000')).toBeInstanceOf(AuthApiError);
    expect(auth.reauthenticate).not.toHaveBeenCalled();
  });
});

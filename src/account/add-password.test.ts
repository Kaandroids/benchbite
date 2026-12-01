import { supabase } from '@/lib/supabase';
import { useIsAccount, useSessionUser } from '@/providers/session-provider';
import { renderHook, waitFor } from '@/test/render';

import { useHasPassword } from './add-password';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('@/providers/session-provider', () => ({
  useIsAccount: jest.fn(),
  useSessionUser: jest.fn(),
}));

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useSessionUser).mockReturnValue({ id: 'user-1' } as never);
  jest.mocked(supabase.rpc).mockResolvedValue({ data: false, error: null } as never);
});

describe('useHasPassword', () => {
  it('asks the database whether the account has a password', async () => {
    jest.mocked(useIsAccount).mockReturnValue(true);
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

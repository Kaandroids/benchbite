import { supabase } from '@/lib/supabase';
import { act, renderHook, waitFor } from '@/test/render';

import { useConnectedAssistants, useDisconnectAssistant } from './connected-assistants';

jest.mock('@/lib/supabase', () => ({
  supabase: { auth: { oauth: { listGrants: jest.fn(), revokeGrant: jest.fn() } } },
}));

const grant = (id: string, name: string, grantedAt: string, logo = '') => ({
  client: { id, name, uri: '', logo_uri: logo },
  scopes: ['openid'],
  granted_at: grantedAt,
});

beforeEach(() => jest.clearAllMocks());

it('lists the grants as assistants, the latest first', async () => {
  jest.mocked(supabase.auth.oauth.listGrants).mockResolvedValue({
    data: [
      grant('a', 'ChatGPT', '2026-12-02T10:00:00Z'),
      grant('b', 'Claude', '2026-12-08T10:00:00Z', 'https://claude.ai/logo.png'),
    ],
    error: null,
  } as never);
  const { result } = await renderHook(() => useConnectedAssistants());
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(result.current.data).toEqual([
    {
      clientId: 'b',
      name: 'Claude',
      logoUri: 'https://claude.ai/logo.png',
      connectedAt: new Date('2026-12-08T10:00:00Z'),
    },
    {
      clientId: 'a',
      name: 'ChatGPT',
      logoUri: undefined,
      connectedAt: new Date('2026-12-02T10:00:00Z'),
    },
  ]);
});

it('fails when the grants cannot be listed', async () => {
  jest.mocked(supabase.auth.oauth.listGrants).mockResolvedValue({
    data: null,
    error: new Error('down'),
  } as never);
  const { result } = await renderHook(() => useConnectedAssistants());
  await waitFor(() => expect(result.current.isError).toBe(true));
});

it('revokes the grant of the client it disconnects', async () => {
  jest.mocked(supabase.auth.oauth.revokeGrant).mockResolvedValue({
    data: {},
    error: null,
  } as never);
  const { result } = await renderHook(() => useDisconnectAssistant());
  await act(() => result.current.mutateAsync('b'));
  expect(supabase.auth.oauth.revokeGrant).toHaveBeenCalledWith({ clientId: 'b' });
});

it('fails when the grant cannot be revoked', async () => {
  jest.mocked(supabase.auth.oauth.revokeGrant).mockResolvedValue({
    data: null,
    error: new Error('down'),
  } as never);
  const { result } = await renderHook(() => useDisconnectAssistant());
  await expect(act(() => result.current.mutateAsync('b'))).rejects.toThrow('down');
});

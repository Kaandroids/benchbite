import { supabase } from '@/lib/supabase';
import { act, renderHook } from '@/test/render';

import { ConsentNeededError, sharedWith, useChangeSharing, type MySharing } from './sharing';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('@/providers/session-provider', () => ({ useIsAccount: () => true }));

const rpc = jest.mocked(supabase.rpc);
const sharing: MySharing = {
  consentGivenAt: '2026-12-27T10:00:00Z',
  defaults: ['workouts', 'records'],
  friends: [{ userId: 'b', exceptions: { workouts: false, body: true }, sharesWithMe: [] }],
};

beforeEach(() => jest.clearAllMocks());

it('shares a scope with a friend by their exception, else the default', () => {
  expect(sharedWith(sharing, 'b', 'workouts')).toBe(false);
  expect(sharedWith(sharing, 'b', 'body')).toBe(true);
  expect(sharedWith(sharing, 'b', 'records')).toBe(true);
  expect(sharedWith(sharing, 'c', 'workouts')).toBe(true);
});

it('says a scope needs the consent first', async () => {
  rpc.mockResolvedValue({ data: null, error: { code: 'BB077', message: 'consent' } } as never);
  const { result } = await renderHook(() => useChangeSharing());
  let failure: unknown;
  await act(async () => {
    failure = await result.current
      .mutateAsync({ kind: 'default', scope: 'workouts', shared: true })
      .catch((error: unknown) => error);
  });
  expect(rpc).toHaveBeenCalledWith('set_share_default', { scope: 'workouts', shared: true });
  expect(failure).toBeInstanceOf(ConsentNeededError);
});

it('lets a friend follow the default again with null', async () => {
  rpc.mockResolvedValue({ data: null, error: null } as never);
  const { result } = await renderHook(() => useChangeSharing());
  await act(() =>
    result.current.mutateAsync({ kind: 'exception', friendId: 'b', scope: 'body', shared: null }),
  );
  expect(rpc).toHaveBeenCalledWith('set_share_exception', {
    friend: 'b',
    scope: 'body',
    shared: null,
  });
});

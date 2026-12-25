import { supabase } from '@/lib/supabase';
import { act, createTestQueryClient, renderHook } from '@/test/render';

import {
  changed,
  ConsentNeededError,
  sharedWith,
  useChangeSharing,
  type MySharing,
} from './sharing';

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

it('shows a change before the server answers, and drops exceptions the default agrees with', () => {
  expect(changed(sharing, { kind: 'default', scope: 'body', shared: true }).defaults).toEqual([
    'workouts',
    'records',
    'body',
  ]);
  expect(
    changed(sharing, { kind: 'exception', friendId: 'b', scope: 'workouts', shared: true })
      .friends[0]?.exceptions,
  ).toEqual({ body: true });
  expect(
    changed(sharing, { kind: 'exception', friendId: 'c', scope: 'targets', shared: true })
      .friends[1],
  ).toEqual({ userId: 'c', exceptions: { targets: true }, sharesWithMe: [] });
  expect(changed(sharing, { kind: 'reset', friendId: 'b' }).friends[0]?.exceptions).toEqual({});
  // A default that comes to agree with an exception removes it; one that does not keeps it.
  expect(
    changed(sharing, { kind: 'default', scope: 'body', shared: true }).friends[0]?.exceptions,
  ).toEqual({ workouts: false });
});

it('keeps the switches of a change still waiting when an earlier one fails', async () => {
  let answerSecond: (value: unknown) => void = () => undefined;
  rpc
    .mockResolvedValueOnce({ data: null, error: { message: 'down' } } as never)
    .mockImplementationOnce(() => new Promise((resolve) => (answerSecond = resolve)) as never);
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(['friends', 'sharing'], sharing);
  const invalidate = jest.spyOn(queryClient, 'invalidateQueries');
  const { result } = await renderHook(() => useChangeSharing(), { queryClient });
  await act(async () => {
    const first = result.current
      .mutateAsync({ kind: 'default', scope: 'body', shared: true })
      .catch(() => undefined);
    void result.current.mutateAsync({ kind: 'default', scope: 'targets', shared: true });
    await first;
  });
  expect(queryClient.getQueryData<MySharing>(['friends', 'sharing'])?.defaults).toContain(
    'targets',
  );
  expect(invalidate).not.toHaveBeenCalled();
  await act(async () => {
    answerSecond({ data: null, error: null });
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['friends', 'sharing'] });
});

it('puts a switch back when the change fails', async () => {
  rpc.mockResolvedValue({ data: null, error: { message: 'down' } } as never);
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(['friends', 'sharing'], sharing);
  const { result } = await renderHook(() => useChangeSharing(), { queryClient });
  await act(async () => {
    await result.current
      .mutateAsync({ kind: 'default', scope: 'body', shared: true })
      .catch(() => undefined);
  });
  expect(queryClient.getQueryData<MySharing>(['friends', 'sharing'])?.defaults).toEqual([
    'workouts',
    'records',
  ]);
});

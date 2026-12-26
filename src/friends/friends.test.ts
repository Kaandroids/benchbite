import { isExpected } from '@/lib/reporting';
import { supabase } from '@/lib/supabase';
import { act, createTestQueryClient, renderHook, waitFor } from '@/test/render';

import {
  friendLink,
  friendName,
  useFriendAction,
  useFriendCode,
  UsernameNeededError,
  useSendFriendRequest,
} from './friends';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('@/providers/session-provider', () => ({ useIsAccount: () => true }));

const rpc = jest.mocked(supabase.rpc);

beforeEach(() => jest.clearAllMocks());

it('links to a code on the website', () => {
  expect(friendLink('7Q4F-K2MX')).toBe('https://www.benchbite.com/add/7Q4F-K2MX');
});

it('names a user by name, else username', () => {
  expect(friendName({ name: 'Anna', username: 'anna' })).toBe('Anna');
  expect(friendName({ name: null, username: 'anna' })).toBe('@anna');
  expect(friendName({ name: null })).toBe('—');
});

it('does not report a missing username as a failure', () => {
  expect(isExpected(new UsernameNeededError())).toBe(true);
});

it('says the user needs a username before a code', async () => {
  rpc.mockResolvedValue({ data: null, error: { code: 'BB073', message: 'username' } } as never);
  const { result } = await renderHook(() => useFriendCode());
  await waitFor(() => expect(result.current.error).toBeInstanceOf(UsernameNeededError));
});

it('reads the feed and Today again when a code makes friends at once', async () => {
  rpc.mockResolvedValue({ data: 'friends', error: null } as never);
  const queryClient = createTestQueryClient();
  const invalidate = jest.spyOn(queryClient, 'invalidateQueries');
  const { result } = await renderHook(() => useSendFriendRequest(), { queryClient });
  await act(() => result.current.mutateAsync('ABCD-EFGH'));
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['friends', 'feed'] });
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['friends', 'feed-summary'] });
});

it.each([
  [{ data: 'sent', error: null }, 'sent'],
  [{ data: 'unknown', error: null }, 'unknown'],
  [{ data: null, error: { code: 'BB074' } }, 'own'],
  [{ data: null, error: { code: 'BB075' } }, 'tooMany'],
])('says what entering a code did', async (answer, expected) => {
  rpc.mockResolvedValue(answer as never);
  const { result } = await renderHook(() => useSendFriendRequest());
  let sent: string | undefined;
  await act(async () => {
    sent = await result.current.mutateAsync('7q4f k2mx');
  });
  expect(rpc).toHaveBeenCalledWith('send_friend_request', { code: '7q4f k2mx' });
  expect(sent).toBe(expected);
});

it('says when a request was gone before it was accepted', async () => {
  rpc.mockResolvedValue({ data: false, error: null } as never);
  const { result } = await renderHook(() => useFriendAction('accept'));
  let added: boolean | undefined;
  await act(async () => {
    added = await result.current.mutateAsync('user-b');
  });
  expect(added).toBe(false);
});

it('accepts a request and reads the lists again', async () => {
  rpc.mockResolvedValue({ data: true, error: null } as never);
  const queryClient = createTestQueryClient();
  const invalidate = jest.spyOn(queryClient, 'invalidateQueries');
  const { result } = await renderHook(() => useFriendAction('accept'), { queryClient });
  await act(() => result.current.mutateAsync('user-b'));
  expect(rpc).toHaveBeenCalledWith('accept_friend_request', { requester: 'user-b' });
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['friends', 'overview'] });
  // What is shared too, as ending a friendship removes its exceptions.
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['friends', 'sharing'] });
  // A friend gained or lost changes the feed and the card on Today.
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['friends', 'feed'] });
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['friends', 'feed-summary'] });
});

it('blocks a user by their id', async () => {
  rpc.mockResolvedValue({ data: null, error: null } as never);
  const { result } = await renderHook(() => useFriendAction('block'));
  await act(() => result.current.mutateAsync('user-b'));
  expect(rpc).toHaveBeenCalledWith('block_user', { blocked: 'user-b' });
});

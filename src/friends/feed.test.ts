import { supabase } from '@/lib/supabase';
import { act, createTestQueryClient, renderHook, waitFor } from '@/test/render';

import {
  entryOfKey,
  highFived,
  useFeedSummary,
  useFriendsFeed,
  useMarkFeedSeen,
  useMyHighFives,
  useSetHighFive,
  type FeedEntry,
} from './feed';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('@/providers/session-provider', () => ({ useIsAccount: () => true }));

const rpc = jest.mocked(supabase.rpc);
const entry = (key: string, at: string): FeedEntry => ({
  kind: 'workout',
  key,
  at,
  name: 'Pull',
  minutes: 50,
  liftedKg: 1000,
  sets: 2,
  friend: { userId: 'b', name: 'Ben', username: 'ben', photoPath: null, since: '' },
  highFives: 0,
  myHighFive: false,
});

beforeEach(() => jest.clearAllMocks());

it('counts a high five given or taken back once', () => {
  const given = highFived(entry('workout:1', 'x'), true);
  expect(given).toMatchObject({ highFives: 1, myHighFive: true });
  expect(highFived(given, true)).toBe(given);
  expect(highFived(given, false)).toMatchObject({ highFives: 0, myHighFive: false });
});

it('pages on after the last entry shown, by its time and key', async () => {
  const page = Array.from({ length: 20 }, (_, index) =>
    entry(`workout:${index}`, `2026-12-${String(28 - index).padStart(2, '0')}T10:00:00Z`),
  );
  rpc.mockResolvedValueOnce({ data: page, error: null } as never);
  rpc.mockResolvedValueOnce({ data: [], error: null } as never);
  const { result } = await renderHook(() => useFriendsFeed());
  await waitFor(() => expect(result.current.hasNextPage).toBe(true));
  await act(() => result.current.fetchNextPage());
  expect(rpc).toHaveBeenLastCalledWith('friends_feed', {
    before_at: '2026-12-09T10:00:00Z',
    before_key: 'workout:19',
    page_size: 20,
  });
  await waitFor(() => expect(result.current.hasNextPage).toBe(false));
});

it('gives a high five at once, and takes it back if it fails', async () => {
  rpc.mockResolvedValue({ data: null, error: { message: 'down' } } as never);
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(['friends', 'feed'], {
    pages: [[entry('workout:1', 'x')]],
    pageParams: [undefined],
  });
  const { result } = await renderHook(() => useSetHighFive(), { queryClient });
  await act(async () => {
    await result.current
      .mutateAsync({ entry: entry('workout:1', 'x'), given: true })
      .catch(() => undefined);
  });
  expect(rpc).toHaveBeenCalledWith('set_high_five', {
    owner: 'b',
    entry_key: 'workout:1',
    given: true,
  });
  expect(
    queryClient.getQueryData<{ pages: FeedEntry[][] }>(['friends', 'feed'])?.pages[0]?.[0]
      ?.myHighFive,
  ).toBe(false);
});

it('reads the feed again once a high five is sent, so it shows what the server kept', async () => {
  rpc.mockResolvedValue({ data: null, error: null } as never);
  const queryClient = createTestQueryClient();
  const invalidate = jest.spyOn(queryClient, 'invalidateQueries');
  const { result } = await renderHook(() => useSetHighFive(), { queryClient });
  await act(() => result.current.mutateAsync({ entry: entry('workout:1', 'x'), given: true }));
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['friends', 'feed'] });
});

it('reads the feed again only once the last quick tap is sent', async () => {
  let answerFirst: (value: unknown) => void = () => undefined;
  rpc
    .mockImplementationOnce(() => new Promise((resolve) => (answerFirst = resolve)) as never)
    .mockResolvedValue({ data: null, error: null } as never);
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(['friends', 'feed'], {
    pages: [[entry('workout:1', 'x')]],
    pageParams: [undefined],
  });
  const invalidate = jest.spyOn(queryClient, 'invalidateQueries');
  const { result } = await renderHook(() => useSetHighFive(), { queryClient });
  let second: Promise<unknown> = Promise.resolve();
  await act(async () => {
    void result.current.mutateAsync({ entry: entry('workout:1', 'x'), given: true });
    second = result.current.mutateAsync({ entry: entry('workout:1', 'x'), given: false });
  });
  await act(async () => {
    answerFirst({ data: null, error: null });
    await second;
  });
  expect(invalidate).toHaveBeenCalledTimes(1);
});

it('reads what an entry key names', () => {
  expect(entryOfKey('workout:12')).toEqual({ kind: 'workout' });
  expect(entryOfKey('meals:2026-12-26:lunch')).toEqual({ kind: 'meals', meal: 'lunch' });
});

it('reads the summary by the day of the user, and marking the feed seen reads it again', async () => {
  rpc.mockResolvedValue({ data: { friends: 1 }, error: null } as never);
  const queryClient = createTestQueryClient();
  const summary = await renderHook(() => useFeedSummary(), { queryClient });
  await waitFor(() => expect(summary.result.current.data).toEqual({ friends: 1 }));
  expect(rpc).toHaveBeenCalledWith('feed_summary', { today: expect.any(String) as string });
  const invalidate = jest.spyOn(queryClient, 'invalidateQueries');
  const seen = await renderHook(() => useMarkFeedSeen(), { queryClient });
  await act(() => seen.result.current.mutateAsync());
  expect(rpc).toHaveBeenCalledWith('mark_feed_seen');
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['friends', 'feed-summary'] });
});

it('reads the high fives the user got', async () => {
  rpc.mockResolvedValue({ data: [], error: null } as never);
  const { result } = await renderHook(() => useMyHighFives());
  await waitFor(() => expect(result.current.data).toEqual([]));
  expect(rpc).toHaveBeenCalledWith('my_high_fives');
});

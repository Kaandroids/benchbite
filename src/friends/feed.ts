// The Friends feed (#967, ADR 0239): friends' workouts and meals with water, high fives on them,
// and what is new for the card on Today, through the functions of 20261229120000_friends_feed.sql.
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';

import { toIsoDate } from '@/i18n/dates';
import { supabase } from '@/lib/supabase';
import type { Meal } from '@/nutrition/meals';
import { useIsAccount } from '@/providers/session-provider';

import type { FriendCard } from './friends';

/** The feed and its summary for Today, which a friend gained or lost changes too. */
export const FEED_KEY = ['friends', 'feed'];
export const SUMMARY_KEY = ['friends', 'feed-summary'];
const HIGH_FIVE_KEY = ['friends', 'high-five'];
const HIGH_FIVES_KEY = ['friends', 'high-fives'];
const PAGE_SIZE = 20;

type EntryBase = {
  key: string;
  at: string;
  friend: FriendCard;
  highFives: number;
  myHighFive: boolean;
};

export type WorkoutEntry = EntryBase & {
  kind: 'workout';
  name: string | null;
  minutes: number;
  liftedKg: number;
  sets: number;
};

export type MealsEntry = EntryBase & {
  kind: 'meals';
  day: string;
  meal: Meal;
  entries: number;
  /** Only while the friend shares calories and macros. */
  kcal: number | null;
  waterMl: number;
};

export type FeedEntry = WorkoutEntry | MealsEntry;

export type FeedSummary = {
  friends: number;
  newEntries: number;
  trainedToday: FriendCard[];
  latest:
    | Omit<WorkoutEntry, 'highFives' | 'myHighFive'>
    | Omit<MealsEntry, 'highFives' | 'myHighFive'>
    | null;
  requests: number;
};

export type HighFive = {
  key: string;
  at: string;
  friend: FriendCard;
  workoutName: string | null;
};

/** The feed, a page at a time, the newest first. */
export function useFriendsFeed() {
  const isAccount = useIsAccount();
  return useInfiniteQuery({
    queryKey: FEED_KEY,
    queryFn: async ({ pageParam }): Promise<FeedEntry[]> => {
      const { data, error } = await supabase.rpc('friends_feed', {
        before_at: pageParam?.at,
        before_key: pageParam?.key,
        page_size: PAGE_SIZE,
      });
      if (error) {
        throw error;
      }
      return data as FeedEntry[];
    },
    initialPageParam: undefined as { at: string; key: string } | undefined,
    // The next page goes on after the last entry shown, by its time and key.
    getNextPageParam: (page) => {
      const last = page.at(-1);
      return page.length === PAGE_SIZE && last ? { at: last.at, key: last.key } : undefined;
    },
    enabled: isAccount,
  });
}

/** What is new for the card on Today, by the user's day. */
export function useFeedSummary() {
  const isAccount = useIsAccount();
  return useQuery({
    queryKey: SUMMARY_KEY,
    queryFn: async (): Promise<FeedSummary> => {
      const { data, error } = await supabase.rpc('feed_summary', { today: toIsoDate(new Date()) });
      if (error) {
        throw error;
      }
      return data as FeedSummary;
    },
    enabled: isAccount,
  });
}

/** Marks the feed as looked at, so that what is new starts again from now. */
export function useMarkFeedSeen() {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { where: 'Could not mark the feed as seen' },
    mutationFn: async () => {
      const { error } = await supabase.rpc('mark_feed_seen');
      if (error) {
        throw error;
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: SUMMARY_KEY }),
  });
}

/** The high fives the user got, the newest first. */
export function useMyHighFives() {
  const isAccount = useIsAccount();
  return useQuery({
    queryKey: HIGH_FIVES_KEY,
    queryFn: async (): Promise<HighFive[]> => {
      const { data, error } = await supabase.rpc('my_high_fives');
      if (error) {
        throw error;
      }
      return data as HighFive[];
    },
    enabled: isAccount,
  });
}

/** Gives a high five on an entry, or takes it back; the button moves at once. */
export function useSetHighFive() {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { where: 'Could not give a high five' },
    mutationFn: async ({ entry, given }: { entry: FeedEntry; given: boolean }) => {
      const { error } = await supabase.rpc('set_high_five', {
        owner: entry.friend.userId,
        entry_key: entry.key,
        given,
      });
      if (error) {
        throw error;
      }
    },
    onMutate: async ({ entry, given }) => {
      await queryClient.cancelQueries({ queryKey: FEED_KEY });
      const previous = queryClient.getQueryData<InfiniteData<FeedEntry[]>>(FEED_KEY);
      queryClient.setQueryData<InfiniteData<FeedEntry[]>>(FEED_KEY, (feed) =>
        feed
          ? {
              ...feed,
              pages: feed.pages.map((page) =>
                page.map((item) =>
                  item.key === entry.key && item.friend.userId === entry.friend.userId
                    ? highFived(item, given)
                    : item,
                ),
              ),
            }
          : feed,
      );
      return { previous };
    },
    onError: (_error, _change, context) => {
      if (queryClient.isMutating({ mutationKey: HIGH_FIVE_KEY }) === 1) {
        queryClient.setQueryData(FEED_KEY, context?.previous);
      }
    },
    // Quick taps are sent one after another, each moving the button at once: only the last one to
    // finish reads the feed again, or puts it back, so that the taps still waiting keep theirs.
    // This one counts itself until it has settled.
    onSettled: () =>
      queryClient.isMutating({ mutationKey: HIGH_FIVE_KEY }) === 1
        ? queryClient.invalidateQueries({ queryKey: FEED_KEY })
        : undefined,
    mutationKey: HIGH_FIVE_KEY,
    scope: { id: 'high-five' },
  });
}

/** An entry with the user's high five given or taken back. */
export function highFived(entry: FeedEntry, given: boolean): FeedEntry {
  if (entry.myHighFive === given) {
    return entry;
  }
  return { ...entry, myHighFive: given, highFives: entry.highFives + (given ? 1 : -1) };
}

/** What an entry key names: a workout, or a meal of a day (ADR 0239). */
export function entryOfKey(key: string): { kind: 'workout' } | { kind: 'meals'; meal: Meal } {
  const [kind, , meal] = key.split(':');
  return kind === 'meals' && meal ? { kind: 'meals', meal: meal as Meal } : { kind: 'workout' };
}

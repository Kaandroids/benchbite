// Friends by code or link (#821, ADR 0237): the user's code, the requests and friends, through the
// functions of 20261226120000_friends.sql, which check the caller and refuse a guest.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { isDbError } from '@/lib/errors';
import { FRIEND_LINK_URL } from '@/lib/links';
import { supabase } from '@/lib/supabase';
import { useIsAccount } from '@/providers/session-provider';

import { FEED_KEY, SUMMARY_KEY } from './feed';
import { SHARING_KEY } from './sharing';

/** The query key of the user's code, which saving a username makes ask again. */
export const CODE_KEY = ['friends', 'code'];
const OVERVIEW_KEY = ['friends', 'overview'];
/** What a friend gained or lost changes: the lists, what is shared, the feed and Today's card. */
export const FRIENDS_CHANGED_KEYS = [OVERVIEW_KEY, SHARING_KEY, FEED_KEY, SUMMARY_KEY];

/** A user as the friends' lists show them. */
export type FriendCard = {
  userId: string;
  name: string | null;
  username: string | null;
  photoPath: string | null;
  /** When the friendship, request or block began. */
  since: string;
};

/** How a friendship ended from a friend's profile, for the list to say so. */
export type FriendEnded = 'removed' | 'blocked' | 'reportedBlocked';

/** A blocked user, by the name they had when blocked. */
export type BlockedCard = { userId: string; name: string | null; since: string };

export type FriendsOverview = {
  friends: FriendCard[];
  received: FriendCard[];
  sent: FriendCard[];
  blocked: BlockedCard[];
};

/** The user has no username yet, which friends need first (BB073). */
export class UsernameNeededError extends Error {
  /** A state the app asks the user to change, not a failure to report. */
  readonly expected = true;

  constructor() {
    super('A username is needed first');
    this.name = 'UsernameNeededError';
  }
}

/** The link that opens a code, to share. */
export function friendLink(code: string): string {
  return FRIEND_LINK_URL + code;
}

/** The name to show for a user: their name, else their username, else a dash. */
export function friendName(card: { name: string | null; username?: string | null }): string {
  return card.name ?? (card.username ? `@${card.username}` : '—');
}

/** The user's code, made the first time; fails with UsernameNeededError before a username. */
export function useFriendCode() {
  const isAccount = useIsAccount();
  return useQuery({
    queryKey: CODE_KEY,
    queryFn: async (): Promise<string> => {
      const { data, error } = await supabase.rpc('my_friend_code');
      if (error) {
        throw isDbError(error, 'usernameNeeded') ? new UsernameNeededError() : error;
      }
      return data;
    },
    enabled: isAccount,
    // A missing username is no failure to try again, and a code changes only when renewed.
    retry: false,
    staleTime: Infinity,
  });
}

/** Gives the user a new code, so that the old code and link find no one. */
export function useRenewFriendCode() {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { where: 'Could not renew the friend code' },
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('renew_friend_code');
      if (error) {
        throw error;
      }
      return data;
    },
    onSuccess: (code) => queryClient.setQueryData(CODE_KEY, code),
  });
}

/** The user's friends, the requests sent to them and by them, and whom they blocked. */
export function useFriendsOverview() {
  const isAccount = useIsAccount();
  return useQuery({
    queryKey: OVERVIEW_KEY,
    queryFn: async (): Promise<FriendsOverview> => {
      const { data, error } = await supabase.rpc('friends_overview');
      if (error) {
        throw error;
      }
      return data as FriendsOverview;
    },
    enabled: isAccount,
  });
}

/**
 * What entering a code did: a request sent, friends already or now (they had asked first), a code
 * that finds no one, the user's own code, or too many tries for now.
 */
export type SendResult = 'sent' | 'friends' | 'unknown' | 'own' | 'tooMany';

/** Sends a request to the owner of a code, as typed. */
export function useSendFriendRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { where: 'Could not send a friend request' },
    mutationFn: async (code: string): Promise<SendResult> => {
      const { data, error } = await supabase.rpc('send_friend_request', { code });
      if (error) {
        if (isDbError(error, 'ownFriendCode')) return 'own';
        if (isDbError(error, 'tooManyFriendTries')) return 'tooMany';
        throw isDbError(error, 'usernameNeeded') ? new UsernameNeededError() : error;
      }
      return data as SendResult;
    },
    onSuccess: (result) => {
      if (result === 'sent') {
        void queryClient.invalidateQueries({ queryKey: OVERVIEW_KEY });
      }
      // A code of someone who asked first makes friends at once.
      if (result === 'friends') {
        for (const queryKey of FRIENDS_CHANGED_KEYS)
          void queryClient.invalidateQueries({ queryKey });
      }
    },
  });
}

type FriendAction = 'accept' | 'decline' | 'cancel' | 'remove' | 'block' | 'unblock';

const CALLS = {
  accept: (id: string) => supabase.rpc('accept_friend_request', { requester: id }),
  decline: (id: string) => supabase.rpc('decline_friend_request', { requester: id }),
  cancel: (id: string) => supabase.rpc('cancel_friend_request', { friend: id }),
  remove: (id: string) => supabase.rpc('remove_friend', { friend: id }),
  block: (id: string) => supabase.rpc('block_user', { blocked: id }),
  unblock: (id: string) => supabase.rpc('unblock_user', { blocked: id }),
} satisfies Record<FriendAction, (id: string) => PromiseLike<{ data: unknown; error: unknown }>>;

/**
 * Accepts, declines or cancels a request, removes a friend, or blocks or unblocks a user. Accepting
 * resolves to false when the request was gone, as cancelled meanwhile.
 */
export function useFriendAction(action: FriendAction) {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { where: `Could not ${action} a friend` },
    mutationFn: async (userId: string): Promise<boolean> => {
      const { data, error } = await CALLS[action](userId);
      if (error) {
        throw error;
      }
      return data !== false;
    },
    // Ending a friendship removes its exceptions and entries too, and accepting adds a friend: what
    // is shared, the feed and the card on Today are read again with the lists.
    onSettled: () =>
      Promise.all(
        FRIENDS_CHANGED_KEYS.map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      ),
  });
}

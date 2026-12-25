// What each friend sees (#966, ADR 0238), and the consent to share health data with friends (#975),
// through the functions of 20261227120000_friend_sharing.sql.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { IconName } from '@/components/ui/icon';
import type { Database } from '@/lib/database.types';
import { isDbError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { useIsAccount } from '@/providers/session-provider';

export type ShareScope = Database['public']['Enums']['share_scope'];

/** The scopes as the screens list them; calories and macros sit under meals. */
export const SCOPES: { scope: ShareScope; icon: IconName; under?: ShareScope }[] = [
  { scope: 'workouts', icon: 'dumbbell' },
  { scope: 'records', icon: 'trophy' },
  { scope: 'body', icon: 'scale' },
  { scope: 'meals', icon: 'meal' },
  { scope: 'meal_nutrition', icon: 'meal', under: 'meals' },
  { scope: 'targets', icon: 'target' },
];

/** The query key of what the user shares, which ending a friendship changes too. */
export const SHARING_KEY = ['friends', 'sharing'];
const CHANGE_KEY = ['friends', 'sharing', 'change'];

export type FriendSharing = {
  userId: string;
  /** Only where this friend differs from the default: shared or not. */
  exceptions: Partial<Record<ShareScope, boolean>>;
  /** What this friend shares with the user. */
  sharesWithMe: ShareScope[];
};

export type MySharing = {
  /** When the consent to share with friends was given, if it holds. */
  consentGivenAt: string | null;
  defaults: ShareScope[];
  friends: FriendSharing[];
};

/** Turning a scope on needs the consent first (BB077). */
export class ConsentNeededError extends Error {
  readonly expected = true;

  constructor() {
    super('The consent to share with friends is needed first');
    this.name = 'ConsentNeededError';
  }
}

/** What the user shares and with whom. */
export function useMySharing() {
  const isAccount = useIsAccount();
  return useQuery({
    queryKey: SHARING_KEY,
    queryFn: async (): Promise<MySharing> => {
      const { data, error } = await supabase.rpc('my_sharing');
      if (error) {
        throw error;
      }
      return data as MySharing;
    },
    enabled: isAccount,
  });
}

/** The icon of a scope. */
export function scopeIcon(scope: ShareScope): IconName {
  return SCOPES.find((item) => item.scope === scope)?.icon ?? 'dumbbell';
}

/** Whether a friend sees a scope: their exception, else the default. */
export function sharedWith(sharing: MySharing, friendId: string, scope: ShareScope): boolean {
  const exception = sharing.friends.find((friend) => friend.userId === friendId)?.exceptions[scope];
  return exception ?? sharing.defaults.includes(scope);
}

/** A change to what is shared. */
export type Change =
  | { kind: 'default'; scope: ShareScope; shared: boolean }
  | { kind: 'exception'; friendId: string; scope: ShareScope; shared: boolean }
  | { kind: 'reset'; friendId: string }
  | { kind: 'consent' }
  | { kind: 'withdraw' };

async function apply(change: Change) {
  switch (change.kind) {
    case 'default':
      return supabase.rpc('set_share_default', { scope: change.scope, shared: change.shared });
    case 'exception':
      return supabase.rpc('set_share_exception', {
        friend: change.friendId,
        scope: change.scope,
        shared: change.shared,
      });
    case 'reset':
      return supabase.rpc('reset_share_exceptions', { friend: change.friendId });
    case 'consent':
      return supabase.rpc('give_friends_consent');
    case 'withdraw':
      return supabase.rpc('withdraw_friends_consent');
  }
}

/**
 * Changes what is shared: a scope of the default or of one friend, all of a friend back to the
 * default, or the consent given or withdrawn. Turning a scope on before the consent fails with
 * ConsentNeededError.
 */
export function useChangeSharing() {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { where: 'Could not change what friends see' },
    mutationFn: async (change: Change) => {
      const { error } = await apply(change);
      if (error) {
        throw isDbError(error, 'friendsConsentNeeded') ? new ConsentNeededError() : error;
      }
    },
    // The switch moves at once, and back if the change fails.
    onMutate: async (change: Change) => {
      await queryClient.cancelQueries({ queryKey: SHARING_KEY });
      const previous = queryClient.getQueryData<MySharing>(SHARING_KEY);
      queryClient.setQueryData<MySharing>(SHARING_KEY, (sharing) =>
        sharing ? changed(sharing, change) : sharing,
      );
      return { previous };
    },
    // Changes wait for each other, but each moved its switch as it was made: only the last one to
    // finish puts things back, or reads what is shared again, so that the ones still waiting keep
    // their switches. This one counts itself until it has settled.
    onError: (_error, _change, context) => {
      if (queryClient.isMutating({ mutationKey: CHANGE_KEY }) === 1) {
        queryClient.setQueryData(SHARING_KEY, context?.previous);
      }
    },
    onSettled: () =>
      queryClient.isMutating({ mutationKey: CHANGE_KEY }) === 1
        ? queryClient.invalidateQueries({ queryKey: SHARING_KEY })
        : undefined,
    mutationKey: CHANGE_KEY,
    // One change after another, so that a later one never lands before an earlier one.
    scope: { id: 'friends-sharing' },
  });
}

/** What is shared once a change is made, as the screens show it before the server answers. */
export function changed(sharing: MySharing, change: Change): MySharing {
  const forFriend = (friendId: string, update: (friend: FriendSharing) => FriendSharing) => {
    const known = sharing.friends.some((friend) => friend.userId === friendId);
    const friends = known
      ? sharing.friends
      : [...sharing.friends, { userId: friendId, exceptions: {}, sharesWithMe: [] }];
    return {
      ...sharing,
      friends: friends.map((friend) => (friend.userId === friendId ? update(friend) : friend)),
    };
  };
  switch (change.kind) {
    case 'default':
      return {
        ...sharing,
        defaults: change.shared
          ? [...new Set([...sharing.defaults, change.scope])]
          : sharing.defaults.filter((scope) => scope !== change.scope),
        // Exceptions that now say what the default says are no exceptions, as on the server.
        friends: sharing.friends.map((friend) => {
          if (friend.exceptions[change.scope] !== change.shared) return friend;
          const { [change.scope]: _, ...rest } = friend.exceptions;
          return { ...friend, exceptions: rest };
        }),
      };
    case 'exception':
      return forFriend(change.friendId, (friend) => {
        const { [change.scope]: _, ...rest } = friend.exceptions;
        const byDefault = sharing.defaults.includes(change.scope);
        // An exception that says what the default says is not kept, as on the server.
        return {
          ...friend,
          exceptions:
            change.shared === byDefault ? rest : { ...rest, [change.scope]: change.shared },
        };
      });
    case 'reset':
      return forFriend(change.friendId, (friend) => ({ ...friend, exceptions: {} }));
    default:
      return sharing;
  }
}

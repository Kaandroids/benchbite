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

const SHARING_KEY = ['friends', 'sharing'];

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

/** Whether a friend sees a scope: their exception, else the default. */
export function sharedWith(sharing: MySharing, friendId: string, scope: ShareScope): boolean {
  const exception = sharing.friends.find((friend) => friend.userId === friendId)?.exceptions[scope];
  return exception ?? sharing.defaults.includes(scope);
}

type Change =
  | { kind: 'default'; scope: ShareScope; shared: boolean }
  | { kind: 'exception'; friendId: string; scope: ShareScope; shared: boolean | null }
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
        // Null follows the default again; the generated type does not know it may be null.
        shared: change.shared as boolean,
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
    onSettled: () => queryClient.invalidateQueries({ queryKey: SHARING_KEY }),
  });
}

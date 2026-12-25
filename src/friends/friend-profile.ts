// A friend's profile (#966, screen 11), as friend_profile() returns it: their profile and each part
// of their data only when they share it with the user (ADR 0238).
import { useQuery } from '@tanstack/react-query';

import { toIsoDate } from '@/i18n/dates';
import { supabase } from '@/lib/supabase';

import type { ShareScope } from './sharing';

export type FriendProfile = {
  profile: {
    userId: string;
    name: string | null;
    username: string | null;
    about: string | null;
    photoPath: string | null;
  };
  sharesWithMe: ShareScope[];
  /** Days in a row, while records are shared. */
  streak: number | null;
  /** This week's workouts, Monday to Sunday, while workouts are shared. */
  week: { day: string; name: string | null; type: string | null; minutes: number }[] | null;
  /** Today's meals and water, while meals are shared; calories only with meal_nutrition. */
  today: {
    meals: {
      meal: 'breakfast' | 'lunch' | 'dinner' | 'snack';
      entries: number;
      kcal: number | null;
    }[];
    waterMl: number;
  } | null;
  /** The latest weight, while body is shared. */
  weight: { kg: number; on: string } | null;
  /** Today's targets, while targets are shared. */
  targets: { calories: number; proteinG: number; carbsG: number; fatG: number } | null;
};

/** A friend's profile by the user's day; null once they are no longer friends. */
export function useFriendProfile(friendId: string) {
  return useQuery({
    queryKey: ['friends', 'profile', friendId],
    queryFn: async (): Promise<FriendProfile | null> => {
      const { data, error } = await supabase.rpc('friend_profile', {
        friend: friendId,
        today: toIsoDate(new Date()),
      });
      if (error) {
        throw error;
      }
      return (data as FriendProfile | null) ?? null;
    },
  });
}

import { useQuery } from '@tanstack/react-query';

import { supabase } from '@/lib/supabase';

/** The longest name `profiles.display_name` accepts. */
export const MAX_DISPLAY_NAME_LENGTH = 30;

/** The query key of the signed-in user's name, which saving the profile (social-profile.ts) sets. */
export const DISPLAY_NAME_KEY = ['profile', 'display-name'];

/**
 * The name to save for what was typed: without the spaces around it, or none if nothing is left.
 * The column refuses control characters, which a pasted tab or line break would bring, so they
 * become spaces.
 */
export function displayNameOf(text: string): string | null {
  const name = text.replace(/\p{Cc}+/gu, ' ').trim();
  return name === '' ? null : name;
}

/** What the signed-in user wants to be called, or null if they gave no name. */
export function useDisplayName() {
  return useQuery({
    queryKey: DISPLAY_NAME_KEY,
    queryFn: async (): Promise<string | null> => {
      const { data, error } = await supabase.from('profiles').select('display_name').maybeSingle();
      if (error) {
        throw error;
      }
      return data?.display_name ?? null;
    },
  });
}

// Reports of profiles (#970, ADR 0240): the user says what is wrong with a friend's profile, and may
// block them with it. The database keeps the profile as it is, and emails support.
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { Constants, type Database } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';

import { FRIENDS_CHANGED_KEYS } from './friends';

export type ProfileReportReason = Database['public']['Enums']['profile_report_reason'];

/** The reasons to choose from, in the order the sheet lists them. */
export const PROFILE_REPORT_REASONS: readonly ProfileReportReason[] =
  Constants.public.Enums.profile_report_reason;

export type ProfileReport = { userId: string; reason: ProfileReportReason; block: boolean };

/**
 * Sends a report. One the database drops, as the same profile again that day, counts as sent, so
 * the user is told the same either way.
 */
export function useReportProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { where: 'Could not report a profile' },
    mutationFn: async ({ userId, reason, block }: ProfileReport) => {
      const { error } = await supabase.rpc('report_profile', {
        reported: userId,
        reason,
        also_block: block,
      });
      if (error) {
        throw error;
      }
    },
    // Blocking ends the friendship: the lists, the feed and Today's card are read again.
    onSettled: (_data, _error, { block }) =>
      block
        ? Promise.all(
            FRIENDS_CHANGED_KEYS.map((queryKey) => queryClient.invalidateQueries({ queryKey })),
          )
        : undefined,
  });
}

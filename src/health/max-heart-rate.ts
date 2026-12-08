import { useQuery } from '@tanstack/react-query';

import { MAX_HEART_RATE_KEY } from '@/history/history';
import { supabase } from '@/lib/supabase';

/** The highest heart rate, and whether a workout measured it rather than the age estimating it. */
export type MaxHeartRate = { bpm: number; measured: boolean };

/**
 * The highest heart rate the user's zones are counted from, as max_heart_rate() gives it (ADR
 * 0209): estimated from the age, or the highest any workout measured once one went above that.
 * Kept with the logs, as a new one may raise it.
 */
export function useMaxHeartRate() {
  return useQuery({
    queryKey: MAX_HEART_RATE_KEY,
    queryFn: async (): Promise<MaxHeartRate | null> => {
      const { data, error } = await supabase.rpc('max_heart_rate').maybeSingle();
      if (error) {
        throw error;
      }
      return data;
    },
  });
}

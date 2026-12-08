import { useQuery } from '@tanstack/react-query';

import { ageIn } from '@/body/body';
import { LOGS_KEY } from '@/history/history';
import { supabase } from '@/lib/supabase';

import { estimatedMaxHeartRate, maxHeartRate } from './zones';

/** The highest heart rate, and whether a workout measured it rather than the age estimating it. */
export type MaxHeartRate = { bpm: number; measured: boolean };

/**
 * The highest heart rate the user's zones are counted from: estimated from the age, or the highest
 * any workout measured once one went above that. Kept with the logs, as a new one may raise it.
 */
export function useMaxHeartRate() {
  return useQuery({
    queryKey: [...LOGS_KEY, 'max-heart-rate'],
    queryFn: async (): Promise<MaxHeartRate | null> => {
      const [profile, highest] = await Promise.all([
        supabase.from('profiles').select('birth_year').maybeSingle(),
        supabase
          .from('workout_logs')
          .select('heart_rate_max')
          .not('heart_rate_max', 'is', null)
          .order('heart_rate_max', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
      if (profile.error) {
        throw profile.error;
      }
      if (highest.error) {
        throw highest.error;
      }
      if (!profile.data) {
        return null;
      }
      const age = ageIn(new Date().getFullYear(), profile.data.birth_year);
      const bpm = maxHeartRate(age, highest.data?.heart_rate_max ?? null);
      return { bpm, measured: bpm !== estimatedMaxHeartRate(age) };
    },
  });
}

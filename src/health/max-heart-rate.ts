import { useQuery } from '@tanstack/react-query';

import { ageIn } from '@/body/body';
import { MAX_HEART_RATE_KEY } from '@/history/history';
import { supabase } from '@/lib/supabase';

import { maxHeartRate, type MaxHeartRate } from './zones';

/**
 * The highest heart rate the user's zones are counted from: estimated from the age, or the highest
 * any workout measured once one went above that. Kept with the logs, as a new one may raise it.
 */
export function useMaxHeartRate() {
  return useQuery({
    queryKey: MAX_HEART_RATE_KEY,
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
      return maxHeartRate(
        ageIn(new Date().getFullYear(), profile.data.birth_year),
        highest.data?.heart_rate_max ?? null,
      );
    },
  });
}

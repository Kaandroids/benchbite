import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';

import { daysBetween, fromIsoDate, toIsoDate } from '@/i18n/dates';
import { supabase } from '@/lib/supabase';
import { reloadTargets } from '@/nutrition/targets';
import { rangeStart, type ProgressRange } from '@/lib/ranges';

import { WEIGHTS_KEY } from './weights-key';

export type WeightEntry = {
  weightKg: number;
  /** The day, YYYY-MM-DD. */
  measuredOn: string;
  /** Whether it came from the phone's health store (ADR 0100), and from which app or scale. */
  fromHealth: boolean;
  source: string | null;
};

const toEntry = (row: {
  weight_kg: number;
  measured_on: string;
  from_health: boolean;
  source: string | null;
}): WeightEntry => ({
  weightKg: row.weight_kg,
  measuredOn: row.measured_on,
  fromHealth: row.from_health,
  source: row.source,
});

/** The signed-in user's latest weight, or null before the first one. */
export function useLatestWeight() {
  return useQuery({
    queryKey: [...WEIGHTS_KEY, 'latest'],
    queryFn: async (): Promise<WeightEntry | null> => {
      const { data, error } = await supabase
        .from('weight_entries')
        .select('weight_kg, measured_on, from_health, source')
        .order('measured_on', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) {
        throw error;
      }
      return data ? toEntry(data) : null;
    },
  });
}

/**
 * The signed-in user's weights from the start of `range` to `today`, oldest first. Another range
 * keeps the last one shown until it loads.
 */
export function useWeightHistory(range: ProgressRange, today: Date) {
  const from = toIsoDate(rangeStart(range, today));
  return useQuery({
    queryKey: [...WEIGHTS_KEY, 'history', from],
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<WeightEntry[]> => {
      const { data, error } = await supabase
        .from('weight_entries')
        .select('weight_kg, measured_on, from_health, source')
        .gte('measured_on', from)
        .order('measured_on');
      if (error) {
        throw error;
      }
      return data.map(toEntry);
    },
  });
}

/** How much the weight changed from the first entry to the last, or null with fewer than two. */
export function weightChange(entries: readonly WeightEntry[]): number | null {
  const first = entries[0];
  const last = entries[entries.length - 1];
  if (!first || !last || entries.length < 2) {
    return null;
  }
  return Math.round((last.weightKg - first.weightKg) * 10) / 10;
}

/** How many days after its range's start the first weight may be, and the range still name it. */
export const RANGE_SLACK_DAYS = 7;

/**
 * The day of the first weight, when it is more than RANGE_SLACK_DAYS after `start`, the range's
 * first day: the change then covers less than the range, which says since when instead (#815).
 * Null when the weights cover the range.
 */
export function changeSince(entries: readonly WeightEntry[], start: Date): Date | null {
  const first = entries[0];
  if (!first) {
    return null;
  }
  const firstOn = fromIsoDate(first.measuredOn);
  return daysBetween(start, firstOn) > RANGE_SLACK_DAYS ? firstOn : null;
}

/** Loads again what follows a weight: the weights, and the targets that depend on the latest. */
export function reloadAfterWeight(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: WEIGHTS_KEY }),
    reloadTargets(queryClient),
  ]);
}

/**
 * Logs today's weight, or corrects it if it was logged today already. The targets depend on the
 * latest weight, so they are loaded again too.
 */
export function useLogWeight() {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { where: 'Could not log the weight' },
    // One save at a time, so that on a slow connection an earlier weight cannot land last.
    scope: { id: 'log-weight' },
    // The calculated targets follow the weight, and today with them, in the same call.
    mutationFn: async (weightKg: number) => {
      const { error } = await supabase.rpc('log_weight', {
        weight_kg: weightKg,
        today: toIsoDate(new Date()),
      });
      if (error) {
        throw error;
      }
    },
    onSuccess: () => reloadAfterWeight(queryClient),
  });
}

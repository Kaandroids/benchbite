import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';

import { toIsoDate } from '@/i18n/dates';
import type { WeightUnit } from '@/i18n/units';
import { readVersioned, writeVersioned } from '@/lib/device-storage';
import { supabase } from '@/lib/supabase';
import { reloadTargets } from '@/nutrition/targets';
import { rangeStart, type ProgressRange } from '@/lib/ranges';
import { lastUser } from '@/providers/session-provider';

import { WEIGHTS_KEY } from './weights-key';

/** The query key of the unit weights are shown in. */
export const WEIGHT_UNIT_KEY = ['profile', 'weight-unit'];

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

/**
 * The unit the signed-in user chose for weights, in the onboarding or the settings; kilograms
 * without a profile.
 */
export function useWeightUnit() {
  return useQuery({
    queryKey: WEIGHT_UNIT_KEY,
    queryFn: async (): Promise<WeightUnit> => {
      const { data, error } = await supabase.from('profiles').select('weight_unit').maybeSingle();
      if (error) {
        throw error;
      }
      const unit = data?.weight_unit ?? 'kg';
      keepWeightUnit(unit);
      return unit;
    },
    // The unit last read on this device, until the profile is: offline, a user of pounds would
    // otherwise see and type kilograms in a workout carried on from before.
    placeholderData: keptWeightUnit,
  });
}

/** Where the unit last read or chosen is kept on the device, with the user it is of. */
const UNIT_STORAGE_KEY = 'profile.weight-unit';
const UNIT_STORAGE_VERSION = 1;

/** Keeps the signed-in user's unit of weight on the device, as it was read or chosen. */
export function keepWeightUnit(unit: WeightUnit) {
  const user = lastUser();
  writeVersioned(UNIT_STORAGE_KEY, UNIT_STORAGE_VERSION, 'kept', user ? { user, unit } : null);
}

/** The unit kept on the device for the user signed in last; none for another user. */
function keptWeightUnit(): WeightUnit | undefined {
  const kept = readVersioned<{ user: string; unit: WeightUnit }>(
    UNIT_STORAGE_KEY,
    UNIT_STORAGE_VERSION,
    'kept',
  );
  return kept && kept.user === lastUser() ? kept.unit : undefined;
}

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

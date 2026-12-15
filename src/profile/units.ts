import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { HeightUnit, Units, WeightUnit } from '@/i18n/units';
import { readVersioned, writeVersioned } from '@/lib/device-storage';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/providers/session-provider';

/**
 * The choices of units the settings offer (#793, ADR 0188): the unit of every weight, in workouts
 * and of the body, with the unit of height.
 */
export const UNIT_CHOICES: readonly Units[] = [
  { weight: 'kg', height: 'cm' },
  { weight: 'kg', height: 'ft' },
  { weight: 'lb', height: 'cm' },
  { weight: 'lb', height: 'ft' },
];

/** A choice of units by a key of its own, as "lb-ft", which its text is named by too. */
export const unitsKey = ({ weight, height }: Units) => `${weight}-${height}` as const;

const QUERY_KEY = ['profile', 'units'];
const MUTATION_KEY = ['set-units'];

/** Where the units last read or chosen are kept on the device, until another user signs in. */
const STORAGE_KEY = 'profile.units';
const STORAGE_VERSION = 1;

/** Keeps the signed-in user's units on the device, as they were read or chosen. */
function keepUnits(units: Units) {
  writeVersioned(STORAGE_KEY, STORAGE_VERSION, 'units', units);
}

/** The units kept on the device, which forgetUnitsOnDevice() clears for another user. */
function keptUnits(): Units | undefined {
  return readVersioned<Units>(STORAGE_KEY, STORAGE_VERSION, 'units') ?? undefined;
}

/** Forgets the units kept on the device, as another user signs in (forgetUserOnDevice()). */
export function forgetUnitsOnDevice() {
  writeVersioned(STORAGE_KEY, STORAGE_VERSION, 'units', null);
}

const unitsQuery = {
  queryKey: QUERY_KEY,
  queryFn: async ({ signal }: { signal: AbortSignal }): Promise<Units> => {
    const { data, error } = await supabase
      .from('profiles')
      .select('weight_unit, height_unit')
      .maybeSingle();
    if (error) {
      throw error;
    }
    const units: Units = { weight: data?.weight_unit ?? 'kg', height: data?.height_unit ?? 'cm' };
    // Not a read a change of units cancelled, which would keep the units from before it.
    if (!signal.aborted) keepUnits(units);
    return units;
  },
  // The units last read on this device, until the profile is: offline, a user of pounds would
  // otherwise see and type kilograms in a workout carried on from before.
  placeholderData: keptUnits,
};

/** The signed-in user's units; kilograms and centimetres without a profile. */
export function useUnits() {
  return useQuery(unitsQuery);
}

/** The unit of every weight, in workouts and of the body (ADR 0188). */
export function useWeightUnit() {
  return useQuery({ ...unitsQuery, select: (units: Units): WeightUnit => units.weight });
}

/** The unit of height, which the body's measurements follow too (#916). */
export function useHeightUnit() {
  return useQuery({ ...unitsQuery, select: (units: Units): HeightUnit => units.height });
}

/**
 * Changes the signed-in user's units. They show at once, also in every weight, and are loaded
 * again once the last change is saved, so that quick changes end on the one saved last.
 */
export function useSetUnits() {
  const queryClient = useQueryClient();
  const session = useSession();
  return useMutation({
    meta: { where: 'Could not save the units' },
    mutationKey: MUTATION_KEY,
    mutationFn: async (units: Units) => {
      if (session.status !== 'ready') {
        throw new Error('Not signed in');
      }
      const { error } = await supabase
        .from('profiles')
        .update({ weight_unit: units.weight, height_unit: units.height })
        .eq('user_id', session.session.user.id);
      if (error) {
        throw error;
      }
    },
    onMutate: async (units) => {
      await queryClient.cancelQueries({ queryKey: QUERY_KEY });
      queryClient.setQueryData(QUERY_KEY, units);
      keepUnits(units);
    },
    onSettled: () =>
      queryClient.isMutating({ mutationKey: MUTATION_KEY }) === 1
        ? queryClient.invalidateQueries({ queryKey: QUERY_KEY })
        : undefined,
  });
}

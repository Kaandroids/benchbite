import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { Units } from '@/i18n/units';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/providers/session-provider';
import { keepWeightUnit, WEIGHT_UNIT_KEY } from '@/weight/weights';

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

const QUERY_KEY = ['profile', 'units'];
const MUTATION_KEY = ['set-units'];

/** The signed-in user's units; kilograms and centimetres without a profile. */
export function useUnits() {
  return useQuery({
    queryKey: QUERY_KEY,
    queryFn: async (): Promise<Units> => {
      const { data, error } = await supabase
        .from('profiles')
        .select('weight_unit, height_unit')
        .maybeSingle();
      if (error) {
        throw error;
      }
      return { weight: data?.weight_unit ?? 'kg', height: data?.height_unit ?? 'cm' };
    },
  });
}

/**
 * Changes the signed-in user's units. They show at once, also in every weight the unit of weight
 * shows, and are loaded again once the last change is saved, so that quick changes end on the one
 * saved last.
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
      await Promise.all([
        queryClient.cancelQueries({ queryKey: QUERY_KEY }),
        queryClient.cancelQueries({ queryKey: WEIGHT_UNIT_KEY }),
      ]);
      queryClient.setQueryData(QUERY_KEY, units);
      queryClient.setQueryData(WEIGHT_UNIT_KEY, units.weight);
      keepWeightUnit(units.weight);
    },
    onSettled: () =>
      queryClient.isMutating({ mutationKey: MUTATION_KEY }) === 1
        ? Promise.all([
            queryClient.invalidateQueries({ queryKey: QUERY_KEY }),
            queryClient.invalidateQueries({ queryKey: WEIGHT_UNIT_KEY }),
          ])
        : undefined,
  });
}

// The unit of weight that workouts show (#794, ADR 0188): the profile's, once workouts follow it.
// Kilograms stay what is stored; only showing and typing a weight convert.
import { type WeightUnit } from '@/i18n/units';
import { useWeightUnit } from '@/weight/weights';

/**
 * Whether workouts follow the profile's unit of weight. Off until every place that shows or takes
 * a workout's weight does, the watch and Bite too, so that a profile of pounds from the onboarding
 * never sees two units at once; the last part of #794 turns it on with the settings' Units.
 */
export const POUNDS_IN_WORKOUTS: boolean = false;

/** The unit of weight workouts show and take. */
export function useWorkoutUnit(): WeightUnit {
  const unit = useWeightUnit().data ?? 'kg';
  return POUNDS_IN_WORKOUTS ? unit : 'kg';
}

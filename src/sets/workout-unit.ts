// The unit of weight that workouts show (#794, ADR 0188): the profile's, once workouts follow it.
// Kilograms stay what is stored; only showing and typing a weight convert.
import { useNumberFormat, weightInUnit, type WeightUnit } from '@/i18n/units';
import { useWeightUnit } from '@/weight/weights';

import { POUNDS_IN_WORKOUTS } from './pounds-flag';

/** The unit of weight workouts show and take. */
export function useWorkoutUnit(): WeightUnit {
  const unit = useWeightUnit().data ?? 'kg';
  return POUNDS_IN_WORKOUTS ? unit : 'kg';
}

/**
 * A weight in kilograms as a whole number in the unit workouts show, as totals and the lifted
 * weight read: `whole(1000)` is "1,000", or "2,205" in pounds, without the unit, which the caller
 * places.
 */
export function useWholeWeight(): { unit: WeightUnit; whole: (kg: number) => string } {
  const { format } = useNumberFormat();
  const unit = useWorkoutUnit();
  return { unit, whole: (kg) => format(Math.round(weightInUnit(unit, kg))) };
}

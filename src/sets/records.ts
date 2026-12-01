import { useTranslation } from 'react-i18next';

import { useNumberFormat, weightInUnit } from '@/i18n/units';
import { minutesAndSeconds } from '@/lib/time';

import type { SetKind } from './fields';
import { useDescribeSet } from './set-words';
import { useWorkoutUnit } from './workout-unit';
import type { SetValues } from './values';

// Kept apart from the queries, so that code without the database, such as a workout in progress,
// can use them.

/**
 * The kinds of record, in the order they are shown (ADR 0024). record_history() keeps the same
 * order to pick the first kind a workout beat; change both together.
 */
export const RECORD_KINDS = [
  'heaviest',
  'one_rep_max',
  'best_set',
  'most_reps',
  'longest_time',
  'most_time',
  'longest_distance',
  'best_pace',
] as const;

export type RecordKind = (typeof RECORD_KINDS)[number];

/** A set with a weight and reps, as a best set is. */
const LIFTED: SetKind = { fields: ['weightKg', 'reps'], timed: false, addedWeight: false };

/** A record's value, such as "85 kg", "80 kg × 8", "1:15" or "3:40 /km". */
export function useRecordFormat() {
  const { t } = useTranslation();
  const { format } = useNumberFormat();
  const describeSet = useDescribeSet();
  const unit = useWorkoutUnit();
  return ({ kind, value, set }: { kind: RecordKind; value: number; set: SetValues }) => {
    switch (kind) {
      case 'heaviest':
        // As the set it was lifted in reads: to the quarter kilogram, or the tenth of a pound.
        return describeSet({ ...set, weightKg: value, reps: null }, LIFTED);
      case 'one_rep_max':
        // An estimate, whole.
        return `${format(Math.round(weightInUnit(unit, value)))} ${unit}`;
      case 'best_set':
        // A set as every screen describes it (#615).
        return describeSet(set, LIFTED);
      case 'most_reps':
        return format(value);
      case 'longest_time':
      case 'most_time':
        return minutesAndSeconds(value);
      case 'longest_distance':
        return `${format(value)} m`;
      case 'best_pace':
        return t('exerciseHistory.pace', { time: minutesAndSeconds(Math.round(value)) });
    }
  };
}

/** The name of a kind of record; the heaviest of an exercise that adds weight is of that weight. */
export function useRecordKindLabel() {
  const { t } = useTranslation();
  return (kind: RecordKind, addedWeight: boolean) =>
    kind === 'heaviest' && addedWeight
      ? t('exerciseHistory.kinds.heaviestAdded')
      : t(`exerciseHistory.kinds.${kind}`);
}

/**
 * How much a record beat the best before it, in the record's unit: "+2.5 kg", "+45 kg volume" for
 * a best set, "+2", "+0:25", or "−0:20 /km" for a faster pace.
 */
export function useRecordGainFormat() {
  const { t } = useTranslation();
  const { format } = useNumberFormat();
  const unit = useWorkoutUnit();
  const gain = (value: number, previous: number) =>
    format(weightInUnit(unit, value - previous), { maximumFractionDigits: 1 });
  return ({ kind, value, previous }: { kind: RecordKind; value: number; previous: number }) => {
    switch (kind) {
      case 'heaviest':
      case 'one_rep_max':
        return `+${gain(value, previous)} ${unit}`;
      case 'best_set':
        // Weight × reps, which a lighter set of more reps can beat.
        return unit === 'lb'
          ? t('exerciseHistory.volumeGainLb', { pounds: gain(value, previous) })
          : t('exerciseHistory.volumeGain', { kilograms: gain(value, previous) });
      case 'most_reps':
        return `+${format(value - previous)}`;
      case 'longest_time':
      case 'most_time':
        return `+${minutesAndSeconds(value - previous)}`;
      case 'longest_distance':
        return `+${format(value - previous)} m`;
      case 'best_pace':
        return `−${t('exerciseHistory.pace', { time: minutesAndSeconds(Math.round(previous - value)) })}`;
    }
  };
}

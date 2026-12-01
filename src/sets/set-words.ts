import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { weightInUnit } from '@/i18n/units';

import type { SetValues } from './values';
import { describeSet, type SetKind, type SetWords } from './fields';
import { useWorkoutUnit } from './workout-unit';

/**
 * A set's numbers in the app's language, as "77,5" in German: two decimals, as a weight steps by a
 * quarter kilogram, and no grouping, so that 2000 m reads as on the watch. A weight in the unit
 * workouts show, a pound to one decimal (ADR 0188). And a number of reps on their own, as "8
 * reps". The same while the language and the unit stay, as the watch's state is sent again when
 * its describer changes (WatchSync), which useNumberFormat()'s format would on every render.
 */
export function useSetWords(): SetWords {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const unit = useWorkoutUnit();
  return useMemo(() => {
    const format = new Intl.NumberFormat(language, {
      maximumFractionDigits: 2,
      useGrouping: false,
    });
    const pounds = new Intl.NumberFormat(language, {
      maximumFractionDigits: 1,
      useGrouping: false,
    });
    return {
      number: (value) => format.format(value),
      reps: (count) => t('sets.reps', { count }),
      weight: (kg) =>
        unit === 'kg' ? `${format.format(kg)} kg` : `${pounds.format(weightInUnit('lb', kg))} lb`,
    };
  }, [t, language, unit]);
}

/** Describes a set in the app's language (describeSet()), the same while the language stays. */
export function useDescribeSet(): (values: SetValues, kind: SetKind) => string {
  const words = useSetWords();
  return useMemo(() => (values, kind) => describeSet(values, kind, words), [words]);
}

import { useTranslation } from 'react-i18next';

import { useWeekRangeFormat, weekStart } from '@/i18n/dates';
import { useNumberFormat, weightInUnit } from '@/i18n/units';
import { minutesAndSeconds } from '@/lib/time';
import type { ExerciseTotal } from '@/sets/exercise-summary';
import { useWorkoutUnit } from '@/sets/workout-unit';

/** What an exercise's sets add up to, such as "1,875 kg" or "4,134 lb", "42 reps", "2:20" or "5,000 m". */
export function useTotalFormat() {
  const { t } = useTranslation();
  const { format } = useNumberFormat();
  const unit = useWorkoutUnit();
  return (total: ExerciseTotal) => {
    switch (total.kind) {
      case 'volume':
        return `${format(Math.round(weightInUnit(unit, total.kilograms)))} ${unit}`;
      case 'reps':
        return t('history.exercise.reps', { count: total.reps });
      case 'time':
        return minutesAndSeconds(total.seconds);
      case 'distance':
        return `${format(total.meters)} m`;
    }
  };
}

/** A week's title: this week, last week, or its days, such as "October 6 – 12". */
export function useWeekTitle(today = new Date()) {
  const { t } = useTranslation();
  const weekRange = useWeekRangeFormat();
  const thisWeek = weekStart(today).getTime();
  return (start: Date) => {
    const weeksAgo = Math.round((thisWeek - start.getTime()) / (7 * 24 * 3600 * 1000));
    if (weeksAgo === 0) {
      return t('history.weekThis');
    }
    if (weeksAgo === 1) {
      return t('history.weekLast');
    }
    return weekRange(start);
  };
}

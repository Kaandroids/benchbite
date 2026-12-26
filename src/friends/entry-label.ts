import { useTranslation } from 'react-i18next';

import type { Meal } from '@/nutrition/meals';

/** What an entry of the feed was, as "Finished a workout: Pull" or "Meal: Lunch". */
export function useEntryLabel() {
  const { t } = useTranslation();
  return (entry: { kind: 'workout'; name?: string | null } | { kind: 'meals'; meal: Meal }) => {
    if (entry.kind === 'meals') {
      return t('friends.feed.meal', { meal: t(`nutrition.meals.${entry.meal}`) });
    }
    return entry.name
      ? t('friends.feed.workoutNamed', { name: entry.name })
      : t('friends.feed.workout');
  };
}

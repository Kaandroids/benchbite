// How each kind read from the store apart from Benchbite's workouts looks (ADR 0100, 0103, 0106),
// wherever it is named: the consent sheet, the ask card and its own cards. What reads it is in
// read-kinds.ts.
import type { IconName } from '@/components/ui/icon';
import type { ColorTokens } from '@/theme';

import type { HealthRead } from './connection';
import type { HealthStore } from './types';

export const READ_LOOKS: Record<
  HealthRead,
  { icon: IconName; color: keyof ColorTokens; background: keyof ColorTokens }
> = {
  weight: { icon: 'scale', color: 'water', background: 'waterBackground' },
  measurements: { icon: 'person', color: 'breakfast', background: 'breakfastBackground' },
  steps: { icon: 'steps', color: 'info', background: 'infoBackground' },
  workouts: { icon: 'run', color: 'dinner', background: 'dinnerBackground' },
};

/**
 * The texts a kind is named by: Health Connect has no waist, so there body measurements are body
 * fat alone (ADR 0224).
 */
export const readTexts = (kind: HealthRead, store: HealthStore) =>
  kind === 'measurements' && store === 'healthConnect' ? 'bodyFat' : kind;

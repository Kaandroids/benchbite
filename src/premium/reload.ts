// What loads again when the user's plan changes, whether by a purchase, a restore or the developer
// tools (ADR 0078, 0079): the workouts, of which some may now wait for premium or come back, the
// workout limits, access to AI and the summary of the plan.
import type { QueryClient } from '@tanstack/react-query';

import { ACCESS_KEY } from '@/ai/access';
import { reloadPlan, WORKOUT_LIMITS_KEY } from '@/workouts/workouts';

/** The query key of the summary of the user's plan. */
export const PLAN_SUMMARY_KEY = ['plan-summary'];

/** Loads again everything that depends on the user's plan. */
export function reloadAfterPlanChange(queryClient: QueryClient) {
  return Promise.all([
    reloadPlan(queryClient),
    queryClient.invalidateQueries({ queryKey: WORKOUT_LIMITS_KEY }),
    queryClient.invalidateQueries({ queryKey: ACCESS_KEY }),
    queryClient.invalidateQueries({ queryKey: PLAN_SUMMARY_KEY }),
  ]);
}

/**
 * After a purchase, loads the plan again while the store's webhook writes it, which takes a few
 * seconds and at worst a minute or more (ADR 0200), so that the app shows premium once the server
 * gives it.
 */
export function reloadWhileStoreWrites(
  queryClient: QueryClient,
  delays = [0, 3_000, 10_000, 30_000, 90_000],
) {
  for (const delay of delays) {
    setTimeout(() => void reloadAfterPlanChange(queryClient), delay);
  }
}

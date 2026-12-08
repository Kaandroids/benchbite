// How a workout's exercises are given to Bite's tools and the connector's (ADR 0052, #848): the
// sets and target of an exercise, within what workout_exercises keeps.
import { z } from 'zod';

import type { Client } from '../supabase.ts';

/** A number of sets, as workout_exercises keeps them. */
export const SETS = z.number().int().min(1).max(10);

/** An exercise's target, of the kind search_exercises names for it, as workout_exercises keeps it. */
export const TARGET = z
  .object({
    reps: z
      .object({ min: z.number().int().min(1).max(100), max: z.number().int().min(1).max(100) })
      .refine(({ min, max }) => max >= min, { message: 'max is at least min' }),
    seconds: z.number().int().min(1).max(3600),
    meters: z.number().int().min(1).max(100000),
  })
  .partial()
  .describe(
    'Reps for an exercise counted in reps, seconds for a timed one, meters for a distance.',
  );

/**
 * The rest each exercise gets when none is given, as the app's editor gives it
 * (src/workouts/draft.ts, ADR 0211): none for a distance, else 90 seconds.
 */
export async function defaultRests(supabase: Client, ids: string[]): Promise<Map<string, number>> {
  const { data, error } = await supabase.from('exercises').select('id, metrics').in('id', ids);
  if (error) throw error;
  return new Map(data.map((x) => [x.id, x.metrics.includes('distance') ? 0 : 90]));
}

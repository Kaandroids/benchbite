// How a workout's exercises are given to Bite's tools and the connector's (ADR 0052, #848): the
// sets and target of an exercise, within what workout_exercises keeps.
import { z } from 'zod';

import type { Client } from '../supabase.ts';
import { type WeightUnit, weightToKg } from '../units.ts';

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

/** A workout's name, as workouts' check allows. */
export const WORKOUT_NAME = z.string().trim().min(1).max(60);

/** The weekdays a workout is planned on, each once. */
export const WEEKDAYS = z
  .array(z.number().int().min(1).max(7))
  .max(7)
  .refine((days) => new Set(days).size === days.length, { message: 'name each weekday once' })
  .describe('The weekdays it is planned on, 1 Monday to 7 Sunday; none keeps it unplanned.');

/** The rest after each set, as workout_exercises keeps it. */
export const REST_SECONDS = z
  .number()
  .int()
  .min(0)
  .max(600)
  .describe('The rest after each set, in seconds.');

/** The user's own target for each set (ADR 0138), within what check_set_targets() allows. */
export const SET_TARGETS = z
  .array(
    z.object({
      weight: z.number().min(0).max(2000).optional(),
      reps: z.number().int().min(1).max(999).optional(),
      seconds: z.number().int().min(1).max(86400).optional(),
    }),
  )
  .min(1)
  .max(10)
  .describe(
    "The user's own target for each set, in order, at most one a set: a weight and reps, or seconds. They come before the range, a set after the last taking the last one's.",
  );

/**
 * What a change does to an exercise a workout keeps (ADR 0211), as changed_workout() takes it: its
 * sets, range, rest and the sets' own targets, each only when it changes.
 */
export const ADJUSTMENT = z.object({
  exerciseId: z.string().min(1).describe('The id of an exercise in the workout.'),
  sets: SETS.optional(),
  target: TARGET.optional(),
  restSeconds: REST_SECONDS.optional(),
  setTargets: SET_TARGETS.optional(),
});

/** Sets' own targets as the database keeps them, their weights in kg as the app stores them (ADR 0188). */
export function setTargetsInKg(targets: z.infer<typeof SET_TARGETS>, unit: WeightUnit) {
  return targets.map(({ weight, reps, seconds }) => ({
    ...(weight !== undefined && { weightKg: weightToKg(unit, weight) }),
    ...(reps !== undefined && { reps }),
    ...(seconds !== undefined && { seconds }),
  }));
}

/** The longest alternative name, as workout_alternatives' check allows and the app's chips show. */
export const ALTERNATIVE_NAME_LENGTH = 12;

export const ALTERNATIVE_NAME = z.string().trim().min(1).max(ALTERNATIVE_NAME_LENGTH);

/**
 * `exercises` with the rest each gets when none is given, as the app's editor gives it
 * (src/workouts/draft.ts, ADR 0211): none for a distance, else 90 seconds.
 */
export async function withDefaultRests<E extends { exerciseId: string; restSeconds?: number }>(
  supabase: Client,
  exercises: E[],
): Promise<(E & { restSeconds: number })[]> {
  const { data, error } = await supabase
    .from('exercises')
    .select('id, metrics')
    .in(
      'id',
      exercises.map((e) => e.exerciseId),
    );
  if (error) throw error;
  const distance = new Set(data.filter((x) => x.metrics.includes('distance')).map((x) => x.id));
  return exercises.map((e) => ({
    ...e,
    restSeconds: e.restSeconds ?? (distance.has(e.exerciseId) ? 0 : 90),
  }));
}

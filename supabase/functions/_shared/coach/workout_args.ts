// How a workout's exercises are given to Bite's tools and the connector's (ADR 0052, #848): the
// sets and target of an exercise, within what workout_exercises keeps.
import { z } from 'zod';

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

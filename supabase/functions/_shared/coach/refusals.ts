// What the database refused, said to the model so that it can correct it rather than try again:
// Bite's tools and the connector's each keep a table of the refusals of what they change.
import { logError } from '../supabase.ts';

/** A tool's refusals: what each code means to the model, what to say otherwise, and what to log. */
export type Refusals = { meanings: Record<string, string>; otherwise: string; log: string };

/** What the database refused, said with `refusals`; a refusal not in them is logged. */
export function refused(error: { code?: string; message?: string }, refusals: Refusals) {
  const meaning = error.code ? refusals.meanings[error.code] : undefined;
  if (!meaning) logError(refusals.log, error);
  return { error: meaning ?? refusals.otherwise };
}

/** When the user has as many own foods as they may, which an estimated item would add to. */
export const NO_MORE_OWN_FOODS =
  'The user has as many foods of their own as they may have, so an item the library does not have cannot be saved; tell them.';

/** A workout's refusals, as save_workout() and edited_workout_exercises() give them. */
export const TARGET_UNSUITED =
  'A target does not suit its exercise: give each exercise the target search_exercises names for it.';
export const EXERCISE_COUNT = 'A workout needs at least one exercise, and may have only so many.';
export const CHANGED_ONCE =
  'An exercise may be changed once, and one put in may not be in the workout already, nor be one taken out.';

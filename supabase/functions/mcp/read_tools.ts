// The connector's own reads, beside the ones it shares with Bite (_shared/coach/read_tools.ts):
// what it needs to change the user's data, as a logged workout's sets to correct (#848, ADR 0210).
import { z } from 'zod';

import { DAY } from '../_shared/coach/day.ts';
import { exerciseNames, read, type ReadContext } from '../_shared/coach/read_tools.ts';
import { defineTool } from '../_shared/coach/tool.ts';
import { type WeightUnit, weightIn } from '../_shared/coach/units.ts';
import { workoutName } from '../_shared/coach/workout.ts';

/** A set as logged_sets keeps it. */
export type LoggedSet = {
  exercise_position: number;
  set_position: number;
  exercise_id: string;
  weight_kg: number | null;
  reps: number | null;
  seconds: number | null;
  meters: number | null;
};

/** A logged set as the assistant reads it, its weight in the user's unit as its field's name says. */
function setOf(set: LoggedSet, unit: WeightUnit) {
  return {
    ...(set.weight_kg != null && {
      [unit === 'lb' ? 'weightLb' : 'weightKg']: weightIn(unit, set.weight_kg),
    }),
    ...(set.reps != null && { reps: set.reps }),
    ...(set.seconds != null && { seconds: set.seconds }),
    ...(set.meters != null && { meters: set.meters }),
  };
}

/** The connector's own reads. */
export const CONNECTOR_READ_TOOLS = [
  defineTool<z.ZodType<{ day: string }>, ReadContext, 'get_workout_log'>({
    name: 'get_workout_log',
    description:
      "The workouts the user logged on a day, with their sets as logged: each workout's id, name and when it started and finished, and its exercises by their place, each with its id, name and sets, weights in the user's unit of workout weights as the field's name says. The ids and places are what correct_workout_log takes.",
    args: z.object({ day: DAY.describe('The day, YYYY-MM-DD.') }),
    run: async ({ day }, { supabase, language, workoutUnit }) => {
      const logs = read(
        await supabase
          .from('workout_logs')
          .select(
            'id, name, type, started_at, finished_at, logged_sets (exercise_position, set_position, exercise_id, weight_kg, reps, seconds, meters)',
          )
          .eq('started_on', day)
          .order('started_at'),
      );
      const names = await exerciseNames(supabase, language, [
        ...new Set(logs.flatMap((log) => log.logged_sets.map((set) => set.exercise_id))),
      ]);
      return logs.map((log) => {
        const places = Map.groupBy(
          log.logged_sets.toSorted(
            (a, b) => a.exercise_position - b.exercise_position || a.set_position - b.set_position,
          ),
          (set) => set.exercise_position,
        );
        return {
          id: log.id,
          name: workoutName(log),
          startedAt: log.started_at,
          finishedAt: log.finished_at,
          exercises: [...places].map(([place, sets]) => ({
            place,
            id: sets[0]!.exercise_id,
            name: names.get(sets[0]!.exercise_id) ?? sets[0]!.exercise_id,
            sets: sets.map((set) => setOf(set, workoutUnit)),
          })),
        };
      });
    },
  }),
];

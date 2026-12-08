// What a connected assistant may change of the user's data (#848, ADR 0210): meals, a food found
// with search_foods or one it estimated itself, which becomes the user's own food as Bite's
// estimates do, corrected and deleted by their id from get_meal_log; the weight; workouts, created,
// changed in place and archived; and the calorie and macro targets. Each tool goes through the
// functions and rows the app uses, with the assistant's token, so the database's rules and row level
// security decide; and each change is marked as the assistant's (assistant_client_id).
import { z } from 'zod';

import { type ReadContext } from '../_shared/coach/read_tools.ts';
import {
  CHANGED_ONCE,
  EXERCISE_COUNT,
  NO_MORE_OWN_FOODS,
  type Refusals,
  refused,
  TARGET_UNSUITED,
} from '../_shared/coach/refusals.ts';
import { SETS, TARGET } from '../_shared/coach/workout_args.ts';
import { defineTool } from '../_shared/coach/tool.ts';
import { addDays, DAY } from '../_shared/coach/day.ts';
import { Constants } from '../_shared/database.types.ts';
import { MAX_SERVING_GRAMS, refOfKey } from '../_shared/foods.ts';
import { MAX_ESTIMATE_ITEMS } from '../_shared/meal/estimate.ts';
import { type LogItem, logItemOfRef } from '../_shared/meal/log.ts';
import { LOGGABLE_DAYS } from '../_shared/meal/limits.ts';
import { KG_PER_LB, toTenth, type WeightUnit, weightToKg } from '../_shared/units.ts';

/** How many grams a meal entry holds, as the database allows. */
const GRAMS = z.number().gt(0).max(MAX_SERVING_GRAMS);

const MEAL = z.enum(Constants.public.Enums.meal);

/** A food of the library, the user's own or a recipe, by the ref search_foods gave. */
const FOUND_ITEM = z.object({
  ref: z.string().describe('The ref search_foods gave the food, as "food:C352032".'),
  grams: GRAMS.describe('How much was eaten, in grams.'),
});

/** A food the assistant estimated, with its values per 100 g, which becomes an own food. */
const ESTIMATED_ITEM = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .describe('What it is, in the language you speak with the user, as "Lentil stew".'),
  grams: GRAMS.describe('How much was eaten, in grams.'),
  per100g: z
    .object({
      kcal: z.number().min(0).max(900),
      proteinG: z.number().min(0).max(100),
      carbsG: z.number().min(0).max(100),
      fatG: z.number().min(0).max(100),
    })
    .describe('Its values per 100 g, which you estimated.'),
});

/** When a meal is logged or changed for a day the app no longer opens. */
const CLOSED_DAY = `Only today and the ${LOGGABLE_DAYS} days before can be logged or changed.`;

/** When the user withdrew their consent to their health data, which meals and weight are. */
const NO_CONSENT =
  'The user withdrew their consent to their health data in the app, so nothing can be logged; tell them.';

/** The database's refusals of a meal logged, corrected or deleted. */
const MEAL_REFUSALS = {
  meanings: {
    BB020: CLOSED_DAY,
    BB021: 'That day has as many meal entries as it may have.',
    BB022: 'That food was deleted or is no longer in the library; search for it again.',
    BB024: NO_MORE_OWN_FOODS,
    BB026: NO_MORE_OWN_FOODS,
    BB063: NO_CONSENT,
    '23503': 'There is no such food; take its ref from search_foods.',
    '23514': 'A value is out of range.',
  },
  otherwise: 'The meal could not be changed just now. Try again in a moment.',
  log: 'A meal of the connector could not be changed',
} satisfies Refusals;

/** The weights the database keeps. */
const WEIGHT_RANGE = 'A weight is 30 to 300 kg.';

/** The database's refusals of a weight. */
const WEIGHT_REFUSALS = {
  meanings: {
    BB063: NO_CONSENT,
    '22023': "Give the user's own date as today.",
    '23514': WEIGHT_RANGE,
    // A weight of 1000 kg or more does not fit the column at all.
    '22003': WEIGHT_RANGE,
  },
  otherwise: 'The weight could not be logged just now. Try again in a moment.',
  log: 'A weight of the connector could not be logged',
} satisfies Refusals;

/**
 * What the database refused, said so that the assistant can correct it; one that is no refusal of
 * the change, as a right the role lacks, is thrown for the server to answer as every tool's.
 */
function refusal(error: { code?: string; message?: string }, refusals: Refusals) {
  if (error.code === '42501') throw error;
  const said = refused(error, refusals);
  return error.code && error.code in refusals.meanings ? said : { ...said, reason: 'unavailable' };
}

/** The database's refusals of a workout created, changed or archived. */
const WORKOUT_REFUSALS = {
  meanings: {
    BB006: "There is no such workout of the user's; take its id from get_workouts.",
    BB007: TARGET_UNSUITED,
    BB008: EXERCISE_COUNT,
    BB009: 'The user has as many workouts as they may have; they can archive one in the app first.',
    BB039:
      'An exercise to change, replace or remove is not in the workout; take it from get_workouts.',
    BB040: CHANGED_ONCE,
    BB051: 'That workout waits for premium; the user can get premium to use it again.',
    BB054: 'Archiving workouts comes with premium.',
    BB057:
      'The exercises of a superset share one rest: give them the same one, or leave it as it is.',
    BB058: "A set's own target does not suit its exercise, or there are more of them than sets.",
    '22023': 'A change must change something, with the weekdays as numbers from 1 to 7.',
    '23514': 'A value is out of range.',
  },
  otherwise: 'The workout could not be saved just now. Try again in a moment.',
  log: 'A workout of the connector could not be saved',
} satisfies Refusals;

/** The database's refusals of the user's targets. */
const TARGET_REFUSALS = {
  meanings: {
    BB037: "The calories are under the user's calorie floor.",
    '23514': 'The values are out of range, or the macros add up to more than the calories.',
  },
  otherwise: 'The targets could not be saved just now. Try again in a moment.',
  log: 'Targets of the connector could not be saved',
} satisfies Refusals;

const EXERCISE_ID = z.string().min(1);

const REST_SECONDS = z
  .number()
  .int()
  .min(0)
  .max(600)
  .describe('The rest after each set, in seconds.');

/** The rest an exercise gets without one given, as the app's editor gives it: none for a distance. */
const restFor = (target: z.infer<typeof TARGET>) => (target.meters != null ? 0 : 90);

const SET_TARGETS = z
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
    "The user's own target for each set, in order, at most one a set: a weight in the unit given and reps, or seconds. They come before the range, a set after the last taking the last one's.",
  );

/** Sets' own targets as the database keeps them, their weights in kg as the app stores them (ADR 0138, ADR 0188). */
function setTargetsInKg(targets: z.infer<typeof SET_TARGETS>, unit: WeightUnit) {
  return targets.map(({ weight, reps, seconds }) => ({
    ...(weight !== undefined && { weightKg: weightToKg(unit, weight) }),
    ...(reps !== undefined && { reps }),
    ...(seconds !== undefined && { seconds }),
  }));
}

const WEEKDAYS = z
  .array(z.number().int().min(1).max(7))
  .max(7)
  .refine((days) => new Set(days).size === days.length, { message: 'name each weekday once' })
  .describe('The weekdays it is planned on, 1 Monday to 7 Sunday; none keeps it unplanned.');

const WORKOUT_NAME = z.string().trim().min(1).max(60);

/** The first day a meal may still be changed on, as far back as the app's day switcher goes. */
const firstOpenDay = (today: string) => addDays(today, -LOGGABLE_DAYS);

/** When no entry of that id is open to change. */
const noEntry = (id: number) =>
  `There is no meal entry ${id} of today or the ${LOGGABLE_DAYS} days before; take its id from get_meal_log.`;

const writeTool = <A extends z.ZodType, Name extends string>(definition: {
  name: Name;
  description: string;
  args: A;
  run: (args: z.infer<A>, context: ReadContext) => Promise<unknown>;
}) => defineTool<A, ReadContext, Name>(definition);

/** The database's refusals of a logged workout's corrected sets. */
const LOG_REFUSALS = {
  meanings: {
    BB010: 'A logged workout needs at least one set.',
    BB011: 'A set does not suit its exercise: give each the values get_workout_log shows for it.',
    BB013: "There is no such logged workout of the user's; take its id from get_workout_log.",
    '23514': 'A value is out of range.',
  },
  otherwise: 'The workout could not be corrected just now. Try again in a moment.',
  log: 'A workout log of the connector could not be corrected',
} satisfies Refusals;

/** A set of a logged workout, as the user did it. */
const LOGGED_SET = z.object({
  weight: z.number().min(0).max(2000).optional(),
  reps: z.number().int().min(1).max(999).optional(),
  seconds: z.number().int().min(1).max(86400).optional(),
  meters: z.number().min(1).max(1000000).optional(),
});

/** The tools that change the user's data, each with whether it can undo or remove something. */
export const WRITE_TOOLS = [
  {
    destructive: false,
    tool: writeTool({
      name: 'log_meal',
      description: `Logs what the user ate in one meal of one day: foods found with search_foods, by their ref, and foods you estimated yourself, from a photo or a description, with their values per 100 g, which become the user's own foods. Give the grams eaten of each. Only today and the ${LOGGABLE_DAYS} days before can be logged. Answers each entry's id and calories.`,
      args: z.object({
        day: DAY.optional().describe("The day, YYYY-MM-DD; the user's today without it."),
        meal: MEAL.describe('The meal.'),
        items: z
          .array(z.union([FOUND_ITEM, ESTIMATED_ITEM]))
          .min(1)
          .max(MAX_ESTIMATE_ITEMS)
          .describe('What was eaten, each food once.'),
      }),
      run: async ({ day, meal, items }, { supabase, today }) => {
        const logged: LogItem[] = [];
        for (const item of items) {
          if ('ref' in item) {
            const ref = refOfKey(item.ref);
            if (!ref) {
              return { error: `There is no food ${item.ref}; take its ref from search_foods.` };
            }
            logged.push(logItemOfRef(ref, item.grams));
          } else {
            const { kcal, proteinG, carbsG, fatG } = item.per100g;
            logged.push({
              name: item.name,
              grams: item.grams,
              kcal,
              protein_g: proteinG,
              carbs_g: carbsG,
              fat_g: fatG,
            });
          }
        }
        const { data, error } = await supabase.rpc('log_meal_estimate', {
          day: day ?? today,
          meal,
          items: logged,
        });
        if (error) return refusal(error, MEAL_REFUSALS);
        return (data ?? []).map((entry) => ({
          id: entry.entry_id,
          kcal: Math.round(entry.kcal),
          ...(entry.created_food && { newOwnFood: true }),
        }));
      },
    }),
  },
  {
    destructive: true,
    tool: writeTool({
      name: 'update_meal_entry',
      description: `Corrects a meal entry, by the id get_meal_log gave: its grams, its meal or its day. Only today and the ${LOGGABLE_DAYS} days before can be changed. To change the food itself, delete the entry and log the right one.`,
      args: z
        .object({
          id: z.number().int().positive().describe("The entry's id, from get_meal_log."),
          grams: GRAMS.optional(),
          meal: MEAL.optional(),
          day: DAY.optional().describe('The day it moves to, YYYY-MM-DD.'),
        })
        .refine(({ grams, meal, day }) => grams !== undefined || meal || day, {
          message: 'give grams, meal or day to change',
        }),
      run: async ({ id, grams, meal, day }, { supabase, today }) => {
        const { data, error } = await supabase
          .from('meal_entries')
          .update({
            ...(grams !== undefined && { grams, portion_unit: null, portion_count: null }),
            ...(meal && { meal }),
            ...(day && { day }),
          })
          .eq('id', id)
          // A day the app no longer opens is not changed either, whatever its entry's id.
          .gte('day', firstOpenDay(today))
          .select('id, day, meal, grams, kcal');
        if (error) return refusal(error, MEAL_REFUSALS);
        const [entry] = data ?? [];
        if (!entry) return { error: noEntry(id) };
        return { ...entry, kcal: Math.round(entry.kcal ?? 0) };
      },
    }),
  },
  {
    destructive: true,
    tool: writeTool({
      name: 'delete_meal_entry',
      description: `Deletes a meal entry, by the id get_meal_log gave, of today or the ${LOGGABLE_DAYS} days before. It cannot be undone.`,
      args: z.object({
        id: z.number().int().positive().describe("The entry's id, from get_meal_log."),
      }),
      run: async ({ id }, { supabase, today }) => {
        const { data, error } = await supabase
          .from('meal_entries')
          .delete()
          .eq('id', id)
          .gte('day', firstOpenDay(today))
          .select('id');
        if (error) return refusal(error, MEAL_REFUSALS);
        if (!data?.length) return { error: noEntry(id) };
        return { deleted: id };
      },
    }),
  },
  {
    destructive: false,
    tool: writeTool({
      name: 'create_workout',
      description:
        "Adds a workout to the user's plan: its name, weekdays and exercises in order, each with its id from search_exercises, its sets and the target search_exercises names for it. The plan's limits hold.",
      args: z.object({
        name: WORKOUT_NAME,
        weekdays: WEEKDAYS,
        exercises: z
          .array(
            z.object({
              exerciseId: EXERCISE_ID.describe("The exercise's id, from search_exercises."),
              sets: SETS,
              target: TARGET,
              restSeconds: REST_SECONDS.optional().describe(
                'The rest after each set, in seconds: without it, none for a distance, else 90.',
              ),
            }),
          )
          .min(1),
      }),
      run: async ({ name, weekdays, exercises }, { supabase, today }) => {
        const { data, error } = await supabase.rpc('save_workout', {
          workout: {
            name,
            weekdays,
            exercises: exercises.map((e) => ({
              ...e,
              restSeconds: e.restSeconds ?? restFor(e.target),
            })),
          },
          today,
        });
        if (error) return refusal(error, WORKOUT_REFUSALS);
        return { id: data };
      },
    }),
  },
  {
    destructive: true,
    tool: writeTool({
      name: 'change_workout',
      description:
        "Changes one of the user's workouts in place, by its id from get_workouts: its name, its weekdays, the sets, target, rest and the sets' own targets of an exercise it has, and exercises swapped in place, removed, or added at the end. What the change does not name stays as it is: an exercise given a new number of sets keeps its own set targets for as many sets, a set added taking the last one's. It changes the alternative in use, from today on.",
      args: z
        .object({
          id: z.number().int().positive().describe("The workout's id, from get_workouts."),
          name: WORKOUT_NAME.optional(),
          weekdays: WEEKDAYS.optional(),
          adjust: z
            .array(
              z.object({
                exerciseId: EXERCISE_ID,
                sets: SETS.optional(),
                target: TARGET.optional(),
                restSeconds: REST_SECONDS.optional(),
                setTargets: SET_TARGETS.optional(),
              }),
            )
            .max(10)
            .optional()
            .describe('Exercises the workout keeps, with what of them changes.'),
          swaps: z
            .array(
              z.object({
                replace: EXERCISE_ID.describe('The id of the exercise in the workout.'),
                with: EXERCISE_ID.describe("The new exercise's id, from search_exercises."),
                sets: SETS,
                target: TARGET,
                restSeconds: REST_SECONDS.optional().describe(
                  'The rest after each set, in seconds: without it, none for a distance, else the one it replaces.',
                ),
              }),
            )
            .max(5)
            .optional(),
          remove: z
            .array(EXERCISE_ID.describe('The id of an exercise in the workout.'))
            .max(5)
            .optional(),
          add: z
            .array(
              z.object({
                exerciseId: EXERCISE_ID.describe("The new exercise's id, from search_exercises."),
                sets: SETS,
                target: TARGET,
                restSeconds: REST_SECONDS.optional().describe(
                  'The rest after each set, in seconds: without it, none for a distance, else 90.',
                ),
              }),
            )
            .max(5)
            .optional(),
          unit: z
            .enum(['kg', 'lb'])
            .optional()
            .describe("The unit of the sets' own target weights, needed when one is given."),
        })
        .refine(
          ({ id: _, unit: __, ...change }) =>
            Object.values(change).some((value) => value !== undefined),
          { message: 'give something to change' },
        )
        .refine(
          ({ adjust, unit }) =>
            unit !== undefined ||
            !adjust?.some((a) => a.setTargets?.some((t) => t.weight !== undefined)),
          { message: 'give the unit of the weights' },
        ),
      run: async ({ id, unit, ...change }, { supabase, today }) => {
        const { error } = await supabase.rpc('change_workout', {
          workout_id: id,
          change: {
            ...change,
            ...(change.adjust && {
              adjust: change.adjust.map(({ setTargets, ...a }) => ({
                ...a,
                ...(setTargets && { setTargets: setTargetsInKg(setTargets, unit ?? 'kg') }),
              })),
            }),
          },
          today,
        });
        if (error) return refusal(error, WORKOUT_REFUSALS);
        return { changed: id };
      },
    }),
  },
  {
    destructive: true,
    tool: writeTool({
      name: 'archive_workout',
      description:
        "Takes a workout out of the user's plan, by its id from get_workouts, keeping it and its history in the archive, where the user can bring it back in the app. A workout cannot be deleted from here.",
      args: z.object({
        id: z.number().int().positive().describe("The workout's id, from get_workouts."),
      }),
      run: async ({ id }, { supabase, today }) => {
        const { error } = await supabase.rpc('set_workout_active', {
          workout_id: id,
          active: false,
          today,
        });
        if (error) return refusal(error, WORKOUT_REFUSALS);
        return { archived: id };
      },
    }),
  },
  {
    destructive: false,
    tool: writeTool({
      name: 'set_targets',
      description:
        "Sets the user's own daily targets, calories and grams of protein, carbs and fat, and puts them in use from today on, in place of the ones the app calculates. The macros' calories, protein and carbs 4 kcal a gram and fat 9, may not add up to more than the calories; and the calories may not be under the user's calorie floor, which the user can only go under in the app.",
      args: z.object({
        calories: z.number().int().min(800).max(6000),
        proteinG: z.number().int().min(0).max(500),
        carbsG: z.number().int().min(0).max(1000),
        fatG: z.number().int().min(0).max(400),
      }),
      run: async (targets, { supabase, today }) => {
        const { error } = await supabase.rpc('save_own_targets_within_floor', { targets, today });
        if (error) return refusal(error, TARGET_REFUSALS);
        return { ...targets, fromDay: today };
      },
    }),
  },
  {
    destructive: true,
    tool: writeTool({
      name: 'correct_workout_log',
      description:
        "Corrects the sets of a workout the user logged, by its id and its exercises' places from get_workout_log: each exercise named gets the sets given, in order, in place of its own; the others stay as they are. A set has the values its exercise records, as get_workout_log shows them. It cannot log a workout, nor add an exercise to one.",
      args: z
        .object({
          id: z
            .number()
            .int()
            .positive()
            .describe("The logged workout's id, from get_workout_log."),
          exercises: z
            .array(
              z.object({
                place: z
                  .number()
                  .int()
                  .min(0)
                  .describe("The exercise's place, from get_workout_log."),
                sets: z.array(LOGGED_SET).max(20).describe('Its sets, none to drop them all.'),
              }),
            )
            .min(1)
            .max(20)
            .refine((list) => new Set(list.map((e) => e.place)).size === list.length, {
              message: 'name each place once',
            }),
          unit: z
            .enum(['kg', 'lb'])
            .optional()
            .describe('The unit of the weights, needed when one is given.'),
        })
        .refine(
          ({ exercises, unit }) =>
            unit !== undefined ||
            !exercises.some((e) => e.sets.some((set) => set.weight !== undefined)),
          { message: 'give the unit of the weights' },
        ),
      run: async ({ id, exercises, unit }, { supabase }) => {
        const { data: logged, error: readError } = await supabase
          .from('logged_sets')
          .select('exercise_position, set_position, exercise_id, weight_kg, reps, seconds, meters')
          .eq('log_id', id)
          .order('exercise_position')
          .order('set_position');
        if (readError) throw readError;
        const places = Map.groupBy(logged, (set) => set.exercise_position);
        if (places.size === 0) return refusal({ code: 'BB013' }, LOG_REFUSALS);
        const missing = exercises.find((e) => !places.has(e.place));
        if (missing) {
          return {
            error: `There is no exercise at place ${missing.place}; take the places from get_workout_log.`,
          };
        }
        const corrected = new Map(exercises.map((e) => [e.place, e.sets]));
        // Every place up to the last, as the app sends it: a gap keeps the others where they are.
        const last = Math.max(...places.keys());
        const log = {
          exercises: Array.from({ length: last + 1 }, (_, place) => {
            const own = places.get(place);
            const sets = corrected.get(place);
            return {
              exerciseId: own?.[0]?.exercise_id ?? null,
              sets: sets
                ? sets.map(({ weight, ...values }) => ({
                    ...values,
                    ...(weight !== undefined && { weightKg: weightToKg(unit ?? 'kg', weight) }),
                  }))
                : (own ?? []).map((set) => ({
                    ...(set.weight_kg != null && { weightKg: set.weight_kg }),
                    ...(set.reps != null && { reps: set.reps }),
                    ...(set.seconds != null && { seconds: set.seconds }),
                    ...(set.meters != null && { meters: set.meters }),
                  })),
            };
          }),
        };
        const { error } = await supabase.rpc('edit_workout_log', { log_id: id, log });
        if (error) return refusal(error, LOG_REFUSALS);
        return { corrected: id };
      },
    }),
  },
  {
    destructive: false,
    tool: writeTool({
      name: 'log_weight',
      description:
        "Logs the user's body weight today, in place of one logged today already. Give it in kg or lb.",
      args: z.object({
        weight: z.number().positive(),
        unit: z.enum(['kg', 'lb']).describe('The unit the weight is in.'),
      }),
      run: async ({ weight, unit }, { supabase, today }) => {
        const kg = toTenth(unit === 'lb' ? weight * KG_PER_LB : weight);
        const { error } = await supabase.rpc('log_weight', { weight_kg: kg, today });
        if (error) return refusal(error, WEIGHT_REFUSALS);
        return { day: today, weightKg: kg };
      },
    }),
  },
];

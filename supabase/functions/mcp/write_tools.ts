// What a connected assistant may change of the user's data (#848, ADR 0210): meals, a food found
// with search_foods or one it estimated itself, which becomes the user's own food as Bite's
// estimates do, corrected and deleted by their id from get_meal_log; the weight; workouts, created,
// changed in place and archived; and the calorie and macro targets. Each tool goes through the
// functions and rows the app uses, with the assistant's token, so the database's rules and row level
// security decide; and each change is marked as the assistant's (assistant_client_id).
import { z } from 'zod';

import { lengthKey, type ReadContext } from '../_shared/coach/read_tools.ts';
import {
  NAME_A_RECIPE_CHANGE,
  namesARecipeChange,
  NO_RECIPE,
  recipeChangeOf,
  recipeOfRef,
} from '../_shared/coach/recipes.ts';
import {
  CHANGED_ONCE,
  EXERCISE_COUNT,
  NO_MORE_OWN_FOODS,
  type Refusals,
  refused,
  TARGET_UNSUITED,
} from '../_shared/coach/refusals.ts';
import {
  ADJUSTMENT,
  ALTERNATIVE_NAME,
  ALTERNATIVE_NAME_LENGTH,
  REST_SECONDS,
  SETS,
  setTargetsInKg,
  TARGET,
  WEEKDAYS,
  withDefaultRests,
  WORKOUT_NAME,
} from '../_shared/coach/workout_args.ts';
import { BACK_TO_CALCULATED_TARGETS } from '../_shared/coach/targets.ts';
import { defineTool } from '../_shared/coach/tool.ts';
import { addDays, DAY } from '../_shared/coach/day.ts';
import { Constants } from '../_shared/database.types.ts';
import {
  type FoodId,
  foodIdOfRef,
  MAX_INGREDIENT_GRAMS,
  MAX_INGREDIENTS,
  MAX_RECIPE_NAME,
  MAX_SERVING_GRAMS,
  MAX_SERVINGS,
  refKey,
  refOfKey,
} from '../_shared/foods.ts';
import { MAX_ESTIMATE_ITEMS } from '../_shared/meal/estimate.ts';
import { type LogItem, logItemOfRef } from '../_shared/meal/log.ts';
import { LOGGABLE_DAYS } from '../_shared/meal/limits.ts';
import { logError } from '../_shared/supabase.ts';
import { bodyWeightToKg, lengthIn } from '../_shared/units.ts';
import {
  MEASUREMENT_ARGS,
  type MeasurementKind,
  measurementValues,
} from '../_shared/coach/measurements.ts';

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

/** The database's refusals of body measurements. */
const MEASUREMENT_REFUSALS = {
  meanings: {
    BB063: NO_CONSENT,
    BB071: "Give the user's own date as today.",
    '23514': 'A length is 10 to 250 cm (4 to 98 in), and body fat 2 to 75 %.',
    '22003': 'A length is 10 to 250 cm (4 to 98 in), and body fat 2 to 75 %.',
  },
  otherwise: 'The measurements could not be logged just now. Try again in a moment.',
  log: 'Body measurements of the connector could not be logged',
} satisfies Refusals;

/** The values logged, in the unit they were given in, by the names the tool takes. */
function lengthsOut(values: Partial<Record<MeasurementKind, number>>, unit: 'cm' | 'in') {
  return Object.fromEntries(
    Object.entries(values).map(([kind, value]) =>
      kind === 'body_fat'
        ? ['bodyFatPercent', value]
        : [lengthKey(kind, unit), lengthIn(unit, value)],
    ),
  );
}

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

/** The database's refusals of an alternative, a recipe or the favourites (ADR 0211). */
const PARITY_REFUSALS = {
  meanings: {
    BB006: "There is no such workout of the user's; take its id from get_workouts.",
    BB007: TARGET_UNSUITED,
    BB008: EXERCISE_COUNT,
    BB027: 'The user has as many favourites as they may; they can take some out first.',
    BB028: 'The user has as many recipes as they may; they can delete one in Nutrition.',
    BB029: 'The user has added as many recipes as they may, deleted ones included.',
    BB039: 'An exercise to replace or remove is not in the workout; take it from get_workouts.',
    BB040: CHANGED_ONCE,
    BB041:
      'The workout has as many alternatives as it may have; switch to one with switch_alternative, or change the workout.',
    BB049:
      'The workout has an alternative of that name already; switch to it with switch_alternative, or pick another name.',
    BB050: 'That alternative is in use already.',
    BB051:
      'That workout or alternative waits for premium: the user can get premium to use it again.',
    BB052:
      'The user has added as many alternatives as their plan allows; they can delete one, or get premium for more.',
    BB068:
      'The user has a recipe of that name already: pick another name, or log the one they have.',
    BB069: 'A food to add is a favourite already, or one to take out is not one; search again.',
    BB070: 'A food is not one the user can log; search for it again with search_foods.',
    P0002: 'There is no such alternative; take its id from get_workouts.',
    '22023': `A change must change something, and leave a new alternative at least one exercise; a recipe's serving weighs at most ${MAX_SERVING_GRAMS} g.`,
    '23514': `A value is out of range: a recipe name of up to ${MAX_RECIPE_NAME} characters, 1 to ${MAX_SERVINGS} servings, up to ${MAX_INGREDIENT_GRAMS} g an ingredient.`,
  },
  otherwise: 'The change could not be made just now. Try again in a moment.',
  log: 'A change of the connector could not be made',
} satisfies Refusals;

/** As PARITY_REFUSALS, a recipe not found being the one to change. */
const RECIPE_CHANGE_REFUSALS = {
  ...PARITY_REFUSALS,
  meanings: { ...PARITY_REFUSALS.meanings, P0002: NO_RECIPE },
} satisfies Refusals;

/** What the assistant is told of a ref search_foods cannot have given. */
const noFood = (ref: string) => ({
  error: `There is no food ${ref}; take its ref from search_foods.`,
});

/** An ingredient of a recipe: a library or own food by its ref, with its grams. */
const INGREDIENT = z.object({
  ref: z
    .string()
    .describe('The ref search_foods gave the food, a library or own food, as "food:C352032".'),
  grams: z.number().positive().max(MAX_INGREDIENT_GRAMS),
});

/** The foods of a recipe's ingredients' refs, none a recipe, or what the assistant is told. */
function ingredientFoods(keys: string[]): { foods: FoodId[] } | { error: string } {
  const found = foodsOfKeys(keys);
  if ('bad' in found) return noFood(found.bad);
  if (found.foods.some((f) => 'recipeId' in f)) {
    return { error: 'A recipe cannot be an ingredient; give the foods it is made of.' };
  }
  return found;
}

/** The refs of `keys` as foods, or the first key that is none. */
function foodsOfKeys(keys: string[]): { foods: FoodId[] } | { bad: string } {
  const foods = [];
  for (const key of keys) {
    const ref = refOfKey(key);
    if (!ref) return { bad: key };
    foods.push(foodIdOfRef(ref));
  }
  return { foods };
}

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
          workout: { name, weekdays, exercises: await withDefaultRests(supabase, exercises) },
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
            .array(ADJUSTMENT)
            .max(10)
            .optional()
            .describe(
              "Exercises the workout keeps, with what of them changes; the weights of the sets' own targets in the unit given.",
            ),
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
        "Sets the user's own daily targets, calories and grams of protein, carbs and fat, and puts them in use from today on, in place of the ones the app calculates. The macros' calories, protein and carbs 4 kcal a gram and fat 9, may not add up to more than the calories; and the calories may not be under the user's calorie floor, which the user can only go under in the app. " +
        `${BACK_TO_CALCULATED_TARGETS}: tell them so before setting their own.`,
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
    destructive: false,
    tool: writeTool({
      name: 'add_alternative',
      description: `Adds an alternative of one of the user's workouts and puts it in use, as for pain, an injury, travel or a gym closed: the version in use with exercises swapped, removed or added at the end. The other alternatives stay, to switch back to with switch_alternative. Name it in the user's language, in at most ${ALTERNATIVE_NAME_LENGTH} characters, as none of the workout's is named; when the workout has no alternatives yet, name the version in use too (currentName), as Gym. Take the ids from get_workouts and search_exercises.`,
      args: z.object({
        workoutId: z.number().int().positive().describe("The workout's id, from get_workouts."),
        name: ALTERNATIVE_NAME.describe("The new alternative's name, as Knee-safe or Hotel."),
        currentName: ALTERNATIVE_NAME.optional().describe(
          'A name for the version in use now, when it has none.',
        ),
        swaps: z
          .array(
            z.object({
              replace: EXERCISE_ID.describe('The id of the exercise in the workout.'),
              with: EXERCISE_ID.describe("The new exercise's id, from search_exercises."),
              sets: SETS,
              target: TARGET,
            }),
          )
          .max(5)
          .optional(),
        remove: z.array(EXERCISE_ID).max(5).optional(),
        add: z
          .array(z.object({ exerciseId: EXERCISE_ID, sets: SETS, target: TARGET }))
          .max(5)
          .optional(),
      }),
      run: async ({ workoutId, name, currentName, swaps = [], remove = [], add = [] }, context) => {
        const { error } = await context.supabase.rpc('apply_assistant_change', {
          kind: 'alternative',
          change: {
            workoutId,
            name,
            ...(currentName && { currentName }),
            edit: { swaps, remove, add },
          },
          today: context.today,
        });
        if (error) return refusal(error, PARITY_REFUSALS);
        return { added: name, workoutId };
      },
    }),
  },
  {
    destructive: false,
    tool: writeTool({
      name: 'switch_alternative',
      description:
        "Puts another alternative of one of the user's workouts in use, as the usual one again once the user is better; the one in use now is kept, to switch to again. Take the alternative's id from get_workouts.",
      args: z.object({
        workoutId: z.number().int().positive().describe("The workout's id, from get_workouts."),
        alternativeId: z
          .number()
          .int()
          .positive()
          .describe("The alternative's id, from get_workouts."),
      }),
      run: async ({ workoutId, alternativeId }, { supabase, today }) => {
        const { error } = await supabase.rpc('apply_assistant_change', {
          kind: 'alternative_switch',
          change: { workoutId, alternativeId },
          today,
        });
        if (error) return refusal(error, PARITY_REFUSALS);
        return { inUse: alternativeId };
      },
    }),
  },
  {
    destructive: false,
    tool: writeTool({
      name: 'save_recipe',
      description:
        "Saves a dish as one of the user's recipes: its name, how many servings it makes and what a serving is, and each ingredient by the ref search_foods gave it, with its grams. Search for each first; a food it does not find can be estimated and logged with log_meal instead, not made an ingredient. Answers the new recipe's ref, which logs and changes it.",
      args: z.object({
        name: z.string().trim().min(1).max(MAX_RECIPE_NAME),
        servings: z.number().int().min(1).max(MAX_SERVINGS),
        servingUnit: z
          .enum(Constants.public.Enums.portion_unit)
          .describe('What a serving is, as a bowl or a slice.'),
        ingredients: z.array(INGREDIENT).min(1).max(MAX_INGREDIENTS),
      }),
      run: async ({ name, servings, servingUnit, ingredients }, { supabase, today }) => {
        const found = ingredientFoods(ingredients.map((i) => i.ref));
        if ('error' in found) return found;
        const { error } = await supabase.rpc('apply_assistant_change', {
          kind: 'recipe',
          change: {
            name,
            servings,
            servingUnit,
            ingredients: ingredients.map((i, index) => ({ ...found.foods[index], grams: i.grams })),
          },
          today,
        });
        if (error) return refusal(error, PARITY_REFUSALS);
        // The recipe just saved, by its name, which no other recipe of the user's in use has.
        const { data: saved, error: readError } = await supabase
          .from('recipes')
          .select('id')
          .eq('name', name)
          .is('archived_at', null)
          .maybeSingle();
        // Saved all the same: without its ref, the assistant finds it with search_foods.
        if (readError) logError('Could not read the recipe just saved', readError);
        return { saved: name, ...(saved && { ref: refKey({ kind: 'recipe', id: saved.id }) }) };
      },
    }),
  },
  {
    destructive: true,
    tool: writeTool({
      name: 'change_recipe',
      description:
        "Changes one of the user's recipes, by the ref search_foods gave it: its name, its servings and what a serving is, and its ingredients, given whole in place of the ones it has, each by its ref with its grams. What the change does not name stays as it is. Read the recipe with get_recipe first. Meals logged with it before keep their values. A recipe cannot be deleted from here.",
      args: z
        .object({
          ref: z.string().describe('The recipe\'s ref, as "recipe:12".'),
          name: z.string().trim().min(1).max(MAX_RECIPE_NAME).optional(),
          servings: z.number().int().min(1).max(MAX_SERVINGS).optional(),
          servingUnit: z.enum(Constants.public.Enums.portion_unit).optional(),
          ingredients: z
            .array(INGREDIENT)
            .min(1)
            .max(MAX_INGREDIENTS)
            .optional()
            .describe('Every ingredient the recipe will have, in order.'),
        })
        .refine(namesARecipeChange, { message: NAME_A_RECIPE_CHANGE }),
      run: async ({ ref, ingredients: given, ...change }, { supabase, language, today }) => {
        const recipe = await recipeOfRef(supabase, language, ref);
        if (!recipe) return { error: NO_RECIPE };
        let ingredients: { food: FoodId; grams: number }[] = recipe.ingredients;
        if (given) {
          const foods = ingredientFoods(given.map((i) => i.ref));
          if ('error' in foods) return foods;
          ingredients = given.map((i, index) => ({ food: foods.foods[index]!, grams: i.grams }));
        }
        const { error } = await supabase.rpc('apply_assistant_change', {
          kind: 'recipe_change',
          change: recipeChangeOf(recipe, change, ingredients),
          today,
        });
        if (error) return refusal(error, RECIPE_CHANGE_REFUSALS);
        return { changed: ref };
      },
    }),
  },
  {
    destructive: true,
    tool: writeTool({
      name: 'change_favourites',
      description:
        "Adds foods and recipes to the user's favourites and takes some out, by the refs search_foods gave them, which marks the favourites: up to 10 in all, each once.",
      args: z
        .object({
          add: z.array(z.string()).max(10).optional().describe('Refs to add, from search_foods.'),
          remove: z.array(z.string()).max(10).optional().describe('Refs to take out.'),
        })
        .refine(({ add = [], remove = [] }) => add.length + remove.length > 0, {
          message: 'name a food to add or take out',
        }),
      run: async ({ add = [], remove = [] }, { supabase, today }) => {
        const adding = foodsOfKeys(add);
        if ('bad' in adding) return noFood(adding.bad);
        const removing = foodsOfKeys(remove);
        if ('bad' in removing) return noFood(removing.bad);
        const { error } = await supabase.rpc('apply_assistant_change', {
          kind: 'favourites',
          change: { add: adding.foods, remove: removing.foods },
          today,
        });
        if (error) return refusal(error, PARITY_REFUSALS);
        return { added: add, removed: remove };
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
        const kg = bodyWeightToKg(unit, weight);
        const { error } = await supabase.rpc('log_weight', { weight_kg: kg, today });
        if (error) return refusal(error, WEIGHT_REFUSALS);
        return { day: today, weightKg: kg };
      },
    }),
  },
  {
    destructive: false,
    tool: writeTool({
      name: 'log_body_measurements',
      description:
        "Logs the user's body measurements today, each in place of the one of its kind logged today already; the others keep their last value. Give the lengths in cm or in, as the user said them, and body fat in percent only when they measured it; left out, it is estimated from the waist, neck and height. Says the body fat today after it.",
      args: MEASUREMENT_ARGS,
      run: async (args, { supabase, today }) => {
        const values = measurementValues(args);
        const { error } = await supabase.from('body_measurements').upsert(
          Object.entries(values).map(([kind, value]) => ({
            kind: kind as MeasurementKind,
            measured_on: today,
            value,
          })),
          { onConflict: 'user_id,kind,measured_on' },
        );
        if (error) return refusal(error, MEASUREMENT_REFUSALS);
        const bodyFat = await supabase
          .rpc('body_fat_days', { from_day: today, to_day: today })
          .maybeSingle();
        if (bodyFat.error) logError('Could not read the body fat after logging', bodyFat.error);
        return {
          day: today,
          logged: lengthsOut(values, args.unit),
          bodyFat: bodyFat.data
            ? { percent: bodyFat.data.value, estimated: bodyFat.data.estimated }
            : null,
        };
      },
    }),
  },
];

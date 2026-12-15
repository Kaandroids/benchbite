// What Bite and the connector look up (#292, #847, ADR 0052, ADR 0205): the user's training,
// meals, weeks, records and plan, and the food and exercise libraries. Each tool reads with the
// token it is given, the user's for Bite, the assistant's for the connector (ADR 0208), so row
// level security and the database's functions decide what it sees; and returns little, to keep
// the answer cheap. Bite's other tools, which propose and keep, are in coach-chat/tools.ts.
import { z } from 'zod';

import { FOOD_QUERY_LENGTH, refKey, refOfRow, tenth } from '../foods.ts';
import type { FoundFood } from '../meal/match.ts';
import type { Language } from '../prompt.ts';
import type { Client } from '../supabase.ts';
import type { ProposalTarget } from './chat.ts';
import { addDays, DAY, daysBetween } from './day.ts';
import { inLanguage } from './names.ts';
import { NO_RECIPE, recipeOfRef, servingOf, valuesOf } from './recipes.ts';
import { favouriteFoods, isSameFood } from './own_foods.ts';
import { type CoachTool, defineTool } from './tool.ts';
import { type WeightUnit, weightIn } from './units.ts';
import { heartRateZones } from '../heart_rate.ts';
import { lengthIn, type LengthUnit, lengthUnitOf } from '../units.ts';
import { lengthKey } from './measurements.ts';
import { alternativeName, workoutName } from './workout.ts';

/** What a read tool needs to run. */
export type ReadContext = {
  supabase: Client;
  /** The language the libraries' foods and exercises are named in. */
  language: Language;
  /** The unit the user's workouts' weights are given in (ADR 0191). */
  workoutUnit: WeightUnit;
  /** The user's today, YYYY-MM-DD, which tells a missed workout from one still to come. */
  today: string;
};

const readTool = <A extends z.ZodType>(definition: CoachTool<A, ReadContext>) =>
  defineTool(definition);

/** The most days one look at the history may cover. */
const MAX_DAYS = 31;

/** The most days one look at the body measurements may cover: a year, as they are few. */
const MAX_MEASUREMENT_DAYS = 366;

/** The most rows one read gives (`max_rows` in config.toml). */
export const READ_ROW_LIMIT = 1000;

/** The shortest a search may be. */
const QUERY_MIN = 2;

const QUERY = z.string().trim().min(QUERY_MIN).max(80);

/**
 * How many exercises a search gives, and how many of the library's it ranks them from: enough
 * for a common word, as "press" matches about a hundred.
 */
const SEARCH_LIMIT = 10;
const SEARCH_ROWS = 100;

/** How many exercises one search may look for, as a change to several workouts needs several. */
const SEARCH_QUERIES = 5;

/** A food name, as long as search_foods() searches. */
export const FOOD_QUERY = z.string().trim().min(FOOD_QUERY_LENGTH.min).max(FOOD_QUERY_LENGTH.max);

/** The records whose value is a weight, or a weight times reps. */
const WEIGHT_RECORDS = new Set(['heaviest', 'one_rep_max', 'best_set']);

/** A field named with its unit, as "liftedKg" or "liftedLb", so that Bite reads the unit with it. */
const unitKey = (name: string, unit: WeightUnit) => `${name}${unit === 'lb' ? 'Lb' : 'Kg'}`;

/** How many of the latest records get_records gives. */
export const LATEST_RECORDS = 15;

/** The tools that only read. */
export const READ_TOOLS = [
  readTool({
    name: 'get_workout_history',
    description:
      "The user's training day by day, from one day to another: the workouts the plan had on each day, before any move to another day; each workout of the day with its status, done, missed, skipped (the user chose to), due (today or later, not done yet) or extra (done on a day it was not due, or again on a day it was done), a moved one on the day it moved to with the day it was planned for; and how long and how much they lifted, extra workouts included, in the user's unit of workout weights as the field's name says.",
    args: z
      .object({
        from: DAY.describe('The first day, YYYY-MM-DD.'),
        to: DAY.describe(`The last day, YYYY-MM-DD, at most ${MAX_DAYS} days after the first.`),
      })
      .refine(({ from, to }) => from <= to && daysBetween(from, to) < MAX_DAYS, {
        message: `from must come before to, at most ${MAX_DAYS} days apart`,
      }),
    run: async ({ from, to }, { supabase, today, workoutUnit }) => {
      const range = { from_day: from, to_day: to, today };
      const [planned, training, history] = await Promise.all([
        supabase.rpc('planned_workouts', range),
        supabase.rpc('day_training', range),
        supabase.rpc('training_history', range),
      ]);
      const plans = Map.groupBy(read(planned), (workout) => workout.day);
      const workouts = Map.groupBy(read(history), (workout) => workout.day);
      return read(training).map((day) => ({
        day: day.day,
        planned: plans.get(day.day)?.map(workoutName) ?? [],
        workouts:
          workouts.get(day.day)?.map((workout) => ({
            name: workoutName(workout),
            status: workout.status,
            ...(workout.planned_for && { plannedFor: workout.planned_for }),
          })) ?? [],
        minutes: day.minutes,
        [unitKey('lifted', workoutUnit)]: weightIn(workoutUnit, day.lifted_kg, 0),
      }));
    },
  }),
  readTool({
    name: 'get_workout_heart_rate',
    description:
      "The heart rate of the workouts the user did from one day to another, as their watch or health app measured it, to read only: each workout's name, when it started, how long it took, its average and highest heart rate, and the minutes in each of five zones, from 50 % to 90 % of the highest heart rate, which is the highest a workout measured or, for Bite, an estimate from the user's age, as `maxHeartRate` says; without one there are no zones. A workout without a heart rate has none. Benchbite keeps no resting heart rate, heart rate variability or sleep.",
    args: z
      .object({
        from: DAY.describe('The first day, YYYY-MM-DD.'),
        to: DAY.describe(`The last day, YYYY-MM-DD, at most ${MAX_DAYS} days after the first.`),
      })
      .refine(({ from, to }) => from <= to && daysBetween(from, to) < MAX_DAYS, {
        message: `from must come before to, at most ${MAX_DAYS} days apart`,
      }),
    run: async ({ from, to }, { supabase }) => {
      const [logs, highest] = await Promise.all([
        supabase
          .from('workout_logs')
          .select(
            'name, type, started_on, started_at, finished_at, heart_rate_avg, heart_rate_max, heart_rate_samples',
          )
          .gte('started_on', from)
          .lte('started_on', to)
          .order('started_at'),
        supabase.rpc('max_heart_rate'),
      ]);
      const max = read(highest)[0];
      return {
        maxHeartRate: max?.bpm ? { bpm: max.bpm, measured: max.measured } : null,
        workouts: read(logs).map((log) => ({
          day: log.started_on,
          name: workoutName(log),
          startedAt: log.started_at,
          // Up to the next minute, as day_training() counts a day's minutes for
          // get_workout_history, so that a workout alone on its day reads the same in both.
          minutes: Math.ceil(
            (new Date(log.finished_at).getTime() - new Date(log.started_at).getTime()) / 60000,
          ),
          heartRate:
            log.heart_rate_avg == null
              ? null
              : {
                  average: Math.round(log.heart_rate_avg),
                  highest: log.heart_rate_max == null ? null : Math.round(log.heart_rate_max),
                  ...(max?.bpm &&
                    log.heart_rate_samples && {
                      zones: heartRateZones(log.heart_rate_samples, max.bpm).map((zone) => ({
                        zone: zone.zone,
                        fromBpm: zone.from,
                        toBpm: zone.to,
                        minutes: Math.round(zone.seconds / 6) / 10,
                      })),
                    }),
                },
        })),
      };
    },
  }),
  readTool({
    name: 'get_meal_log',
    description:
      "What the user ate on one day, meal by meal, with each entry's id, its food's grams and macros.",
    args: z.object({ day: DAY.describe('The day, YYYY-MM-DD.') }),
    run: async ({ day }, { supabase, language }) => {
      const entries = read(
        await supabase
          .from('meal_entries')
          .select(`id, meal, grams, kcal, protein_g, carbs_g, fat_g, ${ENTRY_FOOD}`)
          .eq('day', day)
          .order('created_at'),
      );
      const name = await entryNames(supabase, language, entries);
      return entries.map((entry) => ({
        id: entry.id,
        meal: entry.meal,
        food: name(entry),
        grams: entry.grams,
        kcal: entry.kcal,
        proteinG: entry.protein_g,
        carbsG: entry.carbs_g,
        fatG: entry.fat_g,
      }));
    },
  }),
  readTool({
    name: 'get_week_summary',
    description:
      "The user's eating and training on each day of a week: calories (kcal, whole) and protein (grams, to a tenth) against the targets, and the workouts planned, done and missed.",
    args: z.object({ week_start: DAY.describe('The Monday of the week, YYYY-MM-DD.') }),
    run: async ({ week_start }, { supabase, today }) => {
      const range = { from_day: week_start, to_day: addDays(week_start, 6), today };
      const [nutrition, training, planned] = await Promise.all([
        supabase.rpc('day_nutrition', range),
        supabase.rpc('day_training', range),
        supabase.rpc('planned_workouts', range),
      ]);
      const trained = new Map(read(training).map((day) => [day.day, day]));
      const plans = Map.groupBy(read(planned), (workout) => workout.day);
      return read(nutrition).map((day) => ({
        day: day.day,
        kcal: Math.round(day.kcal),
        // Whole numbers already, or null for a user with no target, which stays null.
        targetKcal: day.target_calories,
        proteinG: tenth(day.protein_g),
        targetProteinG: day.target_protein_g,
        workoutsPlanned: plans.get(day.day)?.length ?? 0,
        workoutsDone: trained.get(day.day)?.done ?? 0,
        workoutsMissed: trained.get(day.day)?.missed ?? 0,
      }));
    },
  }),
  readTool({
    name: 'get_records',
    description: `The user's ${LATEST_RECORDS} latest personal records, the newest first, not all of them: each with the set it came from, its value in the units of its kind (the user's unit of workout weights, as the set's weight field names it, for weights, one-rep maxes and best sets, weight times reps; seconds, meters, seconds per km for pace), and the value it beat.`,
    args: z.object({}),
    run: async (_args, { supabase, language, workoutUnit }) => {
      const records = read(await supabase.rpc('record_history')).slice(0, LATEST_RECORDS);
      // A weight's value, or one of weight times reps, in the unit; others as they are.
      const valueOf = (kind: string, value: number | null) =>
        value != null && WEIGHT_RECORDS.has(kind) ? weightIn(workoutUnit, value) : value;
      const names = await exerciseNames(
        supabase,
        language,
        records.map((r) => r.exercise_id),
      );
      return records.map((record) => ({
        exercise: names.get(record.exercise_id) ?? record.exercise_id,
        kind: record.kind,
        on: record.achieved_on,
        value: valueOf(record.kind, record.value),
        previous: valueOf(record.kind, record.previous),
        [unitKey('weight', workoutUnit)]:
          record.weight_kg == null ? null : weightIn(workoutUnit, record.weight_kg),
        reps: record.reps,
        seconds: record.seconds,
        meters: record.meters,
      }));
    },
  }),
  readTool({
    name: 'search_foods',
    description:
      "Foods in the library and the user's own foods and recipes that match a name, each with its ref, which logs it, its values per 100 g and its usual portion in grams, marking the user's recipes and favourites.",
    args: z.object({ query: FOOD_QUERY.describe('A food name, such as "oat flakes".') }),
    run: async ({ query }, { supabase, language }) => {
      const [found, favourites] = await Promise.all([
        supabase.rpc('search_foods', { language, query }),
        favouriteFoods(supabase, language),
      ]);
      return (read(found) as FoundFood[]).slice(0, 10).map((food) => ({
        name: food.name,
        ref: refKey(refOfRow(food)),
        per100g: {
          kcal: food.kcal,
          proteinG: food.protein_g,
          carbsG: food.carbs_g,
          fatG: food.fat_g,
        },
        portion: { unit: food.portion_unit, grams: food.portion_grams },
        ...(food.recipe_id !== null && { recipe: true }),
        ...(favourites.some((favourite) => isSameFood(favourite, food)) && { favourite: true }),
      }));
    },
  }),
  readTool({
    name: 'search_exercises',
    description: `Exercises in the library and the user's own whose name matches each query, up to ${SEARCH_QUERIES} queries at once, each with the target it takes: reps, seconds, or meters or seconds. Search for every exercise you need in one call.`,
    args: z.object({
      queries: z
        .array(QUERY.describe('An exercise name, such as "squat".'))
        .min(1)
        .max(SEARCH_QUERIES),
    }),
    run: ({ queries }, { supabase, language }) =>
      Promise.all(
        distinctQueries(queries).map(async (query) => {
          const found = await searchExercises(supabase, language, query);
          // A plural finds nothing in names that are singular, as "Sissy Squat" for "sissy
          // squats": it is searched once more without its last s.
          const singular = query.length > QUERY_MIN && /s$/i.test(query);
          return {
            query,
            exercises:
              found.length || !singular
                ? found
                : await searchExercises(supabase, language, query.slice(0, -1)),
          };
        }),
      ),
  }),
  readTool({
    name: 'get_workouts',
    description:
      "The user's active workouts: each one's id, name, weekdays (1 Monday to 7 Sunday) and exercises in use, with their ids, sets, targets and rest in seconds, the user's own target for each set where they set them (weight in the user's unit of workout weights, as its field's name says, and reps or seconds), which come before the range, and a superset number on exercises next to each other done as a superset: one set of each in turn with no rest between them, then the rest; and a workout's alternatives, if it has any (other versions of it, as one for the gym and one for home), each with its id, name, whether it is in use, and the exercises of those not in use, with their sets, targets, rest and own set targets as above. The workout's id is the workout as a whole, whichever alternative is in use; an alternative's id is that version only.",
    args: z.object({}),
    run: async (_args, { supabase, language, workoutUnit }) => {
      const workouts = read(await planWorkouts(supabase));
      const names = await exerciseNames(supabase, language, [
        ...workouts.flatMap((w) => w.workout_exercises.map((e) => e.exercise_id)),
        ...workouts.flatMap((w) =>
          w.workout_alternatives.flatMap((a) => kept(a.exercises).map((e) => e.exerciseId)),
        ),
      ]);
      // One shape for the exercises in use and those an alternative keeps, so that both list alike.
      const exerciseOut = (e: Kept) => ({
        id: e.exerciseId,
        name: names.get(e.exerciseId) ?? e.exerciseId,
        sets: e.sets,
        target: e.target,
        restSeconds: e.restSeconds,
        ...(e.superset != null && { superset: e.superset }),
        ...(Array.isArray(e.setTargets) &&
          e.setTargets.length > 0 && {
            setTargets: e.setTargets.map((t) => setTargetIn(t, workoutUnit)),
          }),
      });
      return workouts.map((workout) => ({
        id: workout.id,
        name: workoutName(workout),
        weekdays: workout.weekdays,
        exercises: workout.workout_exercises.map((e) =>
          exerciseOut({
            exerciseId: e.exercise_id,
            sets: e.sets,
            target: targetOf(e),
            restSeconds: e.rest_seconds,
            superset: e.superset ?? undefined,
            setTargets: e.set_targets as SetTarget[] | null,
          }),
        ),
        ...(workout.workout_alternatives.length > 0 && {
          alternatives: workout.workout_alternatives.map((a) => ({
            id: a.id,
            name: alternativeName(a),
            inUse: a.in_use,
            ...(!a.in_use && {
              exercises: kept(a.exercises).map(exerciseOut),
            }),
          })),
        }),
      }));
    },
  }),
  readTool({
    name: 'get_weight',
    description:
      "The user's body weight on each day they logged one, from one day to another, in the unit they weigh themselves in, as its field's name says, with their goal: what it is, the weight it aims at, if any, and the pace a week they chose. Read it before log_weight, which replaces today's.",
    args: z.object({
      from: DAY.describe('The first day, YYYY-MM-DD.'),
      to: DAY.describe(`The last day, YYYY-MM-DD, at most ${MAX_DAYS} days after the first.`),
    }),
    run: async ({ from, to }, { supabase }) => {
      const days = daysBetween(from, to);
      if (days < 0 || days > MAX_DAYS) {
        return { error: `Give a range of at most ${MAX_DAYS} days, the first day first.` };
      }
      const [entries, unit, basis] = await Promise.all([
        supabase
          .from('weight_entries')
          .select('measured_on, weight_kg')
          .gte('measured_on', from)
          .lte('measured_on', to)
          .order('measured_on'),
        bodyWeightUnit(supabase),
        supabase.rpc('nutrition_targets_basis').maybeSingle(),
      ]);
      if (basis.error) throw basis.error;
      const goal = basis.data?.goal;
      return {
        weights: read(entries).map((entry) => ({
          day: entry.measured_on,
          [unitKey('weight', unit)]: weightIn(unit, entry.weight_kg),
        })),
        goal: goal
          ? {
              kind: goal,
              [unitKey('targetWeight', unit)]:
                basis.data?.target_weight_kg == null
                  ? null
                  : weightIn(unit, basis.data.target_weight_kg),
              [unitKey('weeklyPace', unit)]:
                basis.data?.weekly_pace_kg == null
                  ? null
                  : weightIn(unit, basis.data.weekly_pace_kg, 2),
            }
          : null,
      };
    },
  }),
  readTool({
    name: 'get_body_measurements',
    description:
      "The user's body measurements, from one day to another: each day's waist, hips, chest, neck, upper arm, thigh and calf that they measured, in the unit they measure in, as each field's name says; and their body fat on each day, in percent, the one they entered or else one estimated from their waist, neck and height, and hips for women, by the U.S. Navy method, as `estimated` says. Not their sex or height, which the app keeps. Read it before log_body_measurements, which replaces the day's.",
    args: z.object({
      from: DAY.describe('The first day, YYYY-MM-DD.'),
      to: DAY.describe(
        `The last day, YYYY-MM-DD, at most ${MAX_MEASUREMENT_DAYS} days after the first.`,
      ),
    }),
    run: async ({ from, to }, { supabase }) => {
      const days = daysBetween(from, to);
      if (days < 0 || days > MAX_MEASUREMENT_DAYS) {
        return {
          error: `Give a range of at most ${MAX_MEASUREMENT_DAYS} days, the first day first.`,
        };
      }
      const [rows, bodyFat, unit] = await Promise.all([
        supabase
          .from('body_measurements')
          .select('kind, measured_on, value')
          .neq('kind', 'body_fat')
          .gte('measured_on', from)
          .lte('measured_on', to)
          // Newest first, so that a range with more rows than a read gives loses its oldest.
          .order('measured_on', { ascending: false }),
        supabase.rpc('body_fat_days', { from_day: from, to_day: to }),
        lengthUnit(supabase),
      ]);
      const measured = read(rows);
      // As many rows as one read gives: the oldest day may be cut, so it is left out, and said.
      const cut = measured.length >= READ_ROW_LIMIT ? measured.at(-1)?.measured_on : undefined;
      const byDay = new Map<string, Record<string, number | string>>();
      for (const row of measured) {
        if (row.measured_on === cut) break;
        const day = byDay.get(row.measured_on) ?? { day: row.measured_on };
        day[lengthKey(row.kind, unit)] = lengthIn(unit, row.value);
        byDay.set(row.measured_on, day);
      }
      return {
        ...(cut && {
          note: `More measurements than one read gives: these start after ${cut}. Ask for the days up to ${cut} on their own.`,
        }),
        measurements: [...byDay.values()].reverse(),
        bodyFat: read(bodyFat).map((day) => ({
          day: day.day,
          percent: day.value,
          estimated: day.estimated,
        })),
      };
    },
  }),
  readTool({
    name: 'get_targets',
    description:
      "The user's daily targets today, calories (kcal) and grams of protein, carbs and fat; whether they are the user's own or the ones the app calculates; and what the app calculates them from: the goal, the pace a week the user chose and how active they are. Not their age, height or sex, which the app keeps. Read it before set_targets, which replaces all four.",
    args: z.object({}),
    run: async (_args, { supabase }) => {
      const [basis, unit] = await Promise.all([
        supabase.rpc('nutrition_targets_basis').maybeSingle(),
        bodyWeightUnit(supabase),
      ]);
      if (basis.error) throw basis.error;
      const b = basis.data;
      if (!b) return { targets: null };
      const pace = (kg: number | null) => (kg == null ? null : weightIn(unit, kg, 2));
      return {
        calories: b.calories,
        proteinG: b.protein_g,
        carbsG: b.carbs_g,
        fatG: b.fat_g,
        own: b.own,
        basis: {
          goal: b.goal ?? null,
          [unitKey('weeklyPace', unit)]: pace(b.weekly_pace_kg),
          activity: b.activity_level ?? null,
        },
      };
    },
  }),
  readTool({
    name: 'get_recipe',
    description:
      "One of the user's recipes, by the ref search_foods gave it: its name, how many servings it makes and what a serving is, each ingredient with its ref, grams and calories, and what one serving weighs and adds. Read it before changing a recipe.",
    args: z.object({
      ref: z.string().describe('The recipe\'s ref from search_foods, as "recipe:12".'),
    }),
    run: async ({ ref }, { supabase, language }) => {
      const recipe = await recipeOfRef(supabase, language, ref);
      if (!recipe) return { error: NO_RECIPE };
      return {
        ref,
        name: recipe.name,
        servings: recipe.servings,
        servingUnit: recipe.servingUnit,
        ingredients: recipe.ingredients.map((i) => ({
          ref: i.ref,
          name: i.name,
          grams: i.grams,
          kcal: valuesOf(i.grams, i.per100g).kcal,
        })),
        serving: servingOf(recipe.servings, recipe.ingredients),
      };
    },
  }),
];

/** The unit the user measures their body in, which follows their height's; centimetres without one. */
export async function lengthUnit(supabase: Client): Promise<LengthUnit> {
  const { data, error } = await supabase.from('profiles').select('height_unit').maybeSingle();
  if (error) throw error;
  return lengthUnitOf(data?.height_unit ?? 'cm');
}

/** The unit the user weighs themselves in, as the profile says; kilograms without one. */
export async function bodyWeightUnit(supabase: Client): Promise<WeightUnit> {
  const { data, error } = await supabase.from('profiles').select('weight_unit').maybeSingle();
  if (error) throw error;
  return data?.weight_unit ?? 'kg';
}

export function read<T>({ data, error }: { data: T[] | null; error: unknown }): T[] {
  if (error) throw error;
  return data ?? [];
}

/** What names an entry's food: a food of the library by its id, or an own food's or recipe's name. */
export const ENTRY_FOOD = 'food_id, custom_foods (name), recipes (name)';

type EntryFood = {
  food_id: string | null;
  custom_foods: { name: string } | null;
  recipes: { name: string } | null;
};

/** How to name `entries`' foods: library foods in `language`, else in English, as the app does. */
export async function entryNames(supabase: Client, language: Language, entries: EntryFood[]) {
  const ids = entries.flatMap((entry) => (entry.food_id ? [entry.food_id] : []));
  const names = ids.length
    ? inLanguage(
        read(
          await supabase
            .from('food_names')
            .select('food_id, language, name')
            .in('language', [language, 'en'])
            .in('food_id', ids),
        ).map((row) => ({
          id: row.food_id,
          language: row.language,
          name: row.name,
        })),
        language,
      )
    : new Map<string, string>();
  return (entry: EntryFood) =>
    (entry.food_id && names.get(entry.food_id)) ?? entry.custom_foods?.name ?? entry.recipes?.name;
}

/**
 * Exercises' names in `language`, else their own, which is English, as the app names them
 * (`src/exercises/library.ts`).
 */
export async function exerciseNames(supabase: Client, language: Language, ids: string[]) {
  return new Map((await exerciseRows(supabase, language, ids)).map((row) => [row.id, row.name]));
}

/** What Bite reads of an exercise's target kind (target_kind()). */
const TARGET_WORDS: Record<string, string> = {
  reps: 'reps',
  distance: 'meters or seconds',
  time: 'seconds',
};

/**
 * The exercises `ids`, each named in `language` where the library has a translation, else by its
 * own name, with the target it takes as Bite reads it.
 */
async function exerciseRows(supabase: Client, language: Language, ids: string[]) {
  if (!ids.length) return [];
  const rows = read(
    await supabase
      .from('exercises')
      .select('id, name, target_kind, exercise_translations (name)')
      .in('id', ids)
      .eq('exercise_translations.language', language),
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.exercise_translations[0]?.name ?? row.name,
    target: row.target_kind ? TARGET_WORDS[row.target_kind] : undefined,
  }));
}

/** `queries` each once, whatever its case, as the search ignores it, in their first spelling. */
function distinctQueries(queries: string[]): string[] {
  const seen = new Set<string>();
  const distinct: string[] = [];
  for (const query of queries) {
    const key = query.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    distinct.push(query);
  }
  return distinct;
}

/** How close a name is to what was searched: the name itself, one starting with it, the rest. */
function closeness(name: string, query: string): number {
  const [a, b] = [name.toLowerCase(), query.trim().toLowerCase()];
  return a === b ? 0 : a.startsWith(b) ? 1 : 2;
}

/** The exercises whose name matches `query`, the user's own first, named in `language`. */
async function searchExercises(supabase: Client, language: Language, query: string) {
  const pattern = `%${query.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  // An exercise's own name is its English one; some of the library have a name in German or
  // Turkish too, which the app shows instead. The user's own are searched apart, so that the
  // library's many matches leave room for them. Translations are of the library only, whose
  // exercises are never archived.
  const exercises = () =>
    supabase.from('exercises').select('id, name').is('archived_at', null).ilike('name', pattern);
  const [own, translated, library] = await Promise.all([
    exercises().not('owner_id', 'is', null).limit(SEARCH_LIMIT),
    supabase
      .from('exercise_translations')
      .select('exercise_id, name')
      .eq('language', language)
      .ilike('name', pattern)
      .limit(SEARCH_ROWS),
    exercises().is('owner_id', null).limit(SEARCH_ROWS),
  ]);
  // The user's own first, then the library's by how close the name they matched by is.
  const ranked = [
    ...read(translated).map((row) => ({ id: row.exercise_id, name: row.name })),
    ...read(library),
  ].sort((a, b) => closeness(a.name, query) - closeness(b.name, query));
  const ids = [
    ...new Set([...read(own).map((row) => row.id), ...ranked.map((row) => row.id)]),
  ].slice(0, SEARCH_LIMIT);
  const found = new Map((await exerciseRows(supabase, language, ids)).map((row) => [row.id, row]));
  return ids.flatMap((id) => {
    const row = found.get(id);
    return row ? [{ id, name: row.name, target: row.target }] : [];
  });
}

/** The user's active workouts with their exercises in order, as row level security lets them. */
function planWorkouts(supabase: Client) {
  return supabase
    .from('workouts')
    .select(
      'id, name, type, weekdays, workout_exercises (exercise_id, sets, target_reps_min, target_reps_max, target_seconds, target_meters, rest_seconds, set_targets, position, superset), workout_alternatives (id, name, position, in_use, exercises)',
    )
    .eq('active', true)
    .order('id')
    .order('position', { referencedTable: 'workout_exercises' })
    .order('position', { referencedTable: 'workout_alternatives' });
}

/** The user's own target for one set (ADR 0138), as workout_exercises keeps it. */
type SetTarget = { weightKg?: number | null; reps?: number | null; seconds?: number | null };

/** A set's own target, its weight in the user's unit, with only what it has. */
function setTargetIn(target: SetTarget, unit: WeightUnit) {
  return {
    ...(target.weightKg != null && { [unitKey('weight', unit)]: weightIn(unit, target.weightKg) }),
    ...(target.reps != null && { reps: target.reps }),
    ...(target.seconds != null && { seconds: target.seconds }),
  };
}

/**
 * An exercise of an alternative not in use, as saved_workout() kept it (ADR 0061); get_workouts
 * maps the exercises in use into it too, so that both list alike.
 */
type Kept = {
  exerciseId: string;
  sets: number;
  target: ProposalTarget;
  restSeconds: number;
  /** As saved_workout() keeps it; missing on one on its own. */
  superset?: number;
  /**
   * The user's own, in kilograms (ADR 0138): missing on one kept without them or before them, null
   * on an exercise in use without them.
   */
  setTargets?: SetTarget[] | null;
};

/** The exercises an alternative keeps, none for the one in use. */
export function kept(exercises: unknown) {
  return Array.isArray(exercises) ? (exercises as Kept[]) : [];
}

/**
 * An exercise's target as save_workout() takes it. As saved_workout() reads it in the database
 * (20261030230000_coach_proposals.sql): change both together.
 */
export function targetOf(e: {
  target_reps_min: number | null;
  target_reps_max: number | null;
  target_seconds: number | null;
  target_meters: number | null;
}): ProposalTarget {
  return {
    // workout_exercises' check sets the most reps with the least: one never comes alone.
    ...(e.target_reps_min !== null && {
      reps: { min: e.target_reps_min, max: e.target_reps_max ?? e.target_reps_min },
    }),
    ...(e.target_seconds !== null && { seconds: e.target_seconds }),
    ...(e.target_meters !== null && { meters: e.target_meters }),
  };
}

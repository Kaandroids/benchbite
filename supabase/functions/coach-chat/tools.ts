// Bite's tools (#292, ADR 0052): what it looks up, the user's training, meals, weeks, records and
// plan, and the food and exercise libraries, which the connector shares (_shared/coach/read_tools.ts,
// ADR 0205); the changes it may propose, which the user applies (ADR 0058), to the food log too
// (ADR 0068), and new recipes and changes to the favourites (ADR 0172); the meals it estimates, as
// cards the user adds (ADR 0062); and the notes it keeps about the user (ADR 0071). Each tool runs
// with the user's token, so row level security and the database's functions decide what it sees
// and may do, and returns little, to keep the answer cheap.
import { z } from 'zod';

import type {
  AdjustedExercise,
  CardFeature,
  CardNote,
  CardSetTarget,
  DayTargets,
  ExerciseChanges,
  FoodLogChange,
  FoodLogEntry,
  MealCard,
  NoteCard,
  ProposalCard,
} from '../_shared/coach/chat.ts';
import { addDays, DAY } from '../_shared/coach/day.ts';
import {
  MEASUREMENT_ARGS,
  type MeasurementKind,
  measurementValues,
} from '../_shared/coach/measurements.ts';
import { favouriteFoods, isSameFood } from '../_shared/coach/own_foods.ts';
import {
  ENTRY_FOOD,
  entryNames,
  exerciseNames,
  FOOD_QUERY,
  kept,
  read,
  type ReadContext,
  READ_TOOLS,
  targetOf,
} from '../_shared/coach/read_tools.ts';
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
import { type CoachTool, defineTool } from '../_shared/coach/tool.ts';
import { Constants, type Tables } from '../_shared/database.types.ts';
import {
  MAX_INGREDIENT_GRAMS,
  MAX_INGREDIENTS,
  MAX_RECIPE_NAME,
  MAX_SERVING_GRAMS,
  MAX_SERVINGS,
  nameKey,
  tenth,
} from '../_shared/foods.ts';
import {
  ingredientChange,
  NAME_A_RECIPE_CHANGE,
  namesARecipeChange,
  NO_RECIPE,
  recipeChangeOf,
  recipeOfRef,
} from '../_shared/coach/recipes.ts';
import type { Tool } from '../_shared/llm/mod.ts';
import { MAX_ESTIMATE_ITEMS } from '../_shared/meal/estimate.ts';
import { ModelItem } from '../_shared/meal/item.ts';
import { LOGGABLE_DAYS } from '../_shared/meal/limits.ts';
import { logItemOf } from '../_shared/meal/log.ts';
import { matchItems, per100Of } from '../_shared/meal/match.ts';
import type { Language } from '../_shared/prompt.ts';
import { type Client, logError } from '../_shared/supabase.ts';
import { bodyWeightToKg, type WeightUnit } from '../_shared/units.ts';
import { mealAt } from './meal_card.ts';
import {
  favouriteOf,
  foodIdOf,
  foodsNamed,
  type CardRecipeIngredient,
  type RecipeIngredient,
  recipeCard,
  recipeChangeCard,
} from './own_foods.ts';

export type ToolContext = ReadContext & {
  /** The thread the answer goes on in, which a proposal or a meal card belongs to. */
  threadId: number;
  /**
   * The device's local time, HH:MM, when the app sends it, which picks the meal of a card the user
   * named none for.
   */
  localTime?: string;
  /**
   * Whether the user's message has words. A photo alone never asks for a change to the food log,
   * whatever text it shows.
   */
  hasText: boolean;
  /** Whether the user lets Bite save notes from chats, as the snapshot read it; unknown asks. */
  savesNotes?: boolean;
  /** The cards added since ADR 0211 that the app shows; none from older builds. */
  cards?: ReadonlySet<CardFeature>;
};

/** Why Bite proposes a change, in the user's language, as the card shows it. */
const WHY = z.string().trim().min(1).max(120);

/**
 * What a change to a workout's exercises does to its supersets, as edited_workout_exercises()
 * keeps them (ADR 0137), for every tool that takes EDIT.
 */
const EDIT_SUPERSETS =
  "An exercise swapped in takes the other's place in its superset, one added joins none, and a superset left with one exercise is no longer one.";

/**
 * What a change does to a workout's exercises (edited_workout_exercises()): exercises swapped in
 * place, removed, and added at the end, each with why.
 */
const EDIT = {
  swaps: z
    .array(
      z.object({
        replace: z.string().min(1).describe('The id of the exercise in the workout.'),
        with: z.string().min(1).describe("The new exercise's id."),
        sets: SETS,
        target: TARGET,
        why: WHY,
      }),
    )
    .max(5)
    .optional(),
  remove: z
    .array(
      z.object({
        exerciseId: z.string().min(1).describe('The id of the exercise in the workout.'),
        why: WHY,
      }),
    )
    .max(5)
    .optional(),
  add: z
    .array(
      z.object({
        exerciseId: z.string().min(1).describe("The new exercise's id."),
        sets: SETS,
        target: TARGET,
        why: WHY,
      }),
    )
    .max(5)
    .optional(),
};

type Edit = z.infer<z.ZodObject<typeof EDIT>>;

/**
 * What else a change does to a workout (ADR 0211), as the connector's change_workout() takes it:
 * its name, weekdays, and the sets, range, rest and own set targets of an exercise it keeps.
 */
const SETTINGS = {
  name: WORKOUT_NAME.optional().describe("The workout's new name."),
  weekdays: WEEKDAYS.optional().describe('Its new weekdays, 1 Monday to 7 Sunday.'),
  adjust: z
    .array(ADJUSTMENT.extend({ why: WHY.optional() }))
    .max(10)
    .optional()
    .describe(
      "Exercises the workout keeps, with what of them changes; the weights of the sets' own targets in the user's unit of workout weights.",
    ),
};

type Settings = z.infer<z.ZodObject<typeof SETTINGS>>;

/** The database's refusals of a proposal. */
const REFUSALS = {
  meanings: {
    BB006: "That workout is not the user's.",
    BB007: TARGET_UNSUITED,
    BB008: EXERCISE_COUNT,
    BB037: "The calories are under the user's calorie floor.",
    BB038: 'The user has too many changes waiting; ask them to decide those first.',
    BB039: 'An exercise to replace or remove is not in the workout; take it from get_workouts.',
    BB040: CHANGED_ONCE,
    BB041:
      'The workout has as many alternatives as it may have; switch to one with propose_alternative_switch, or change the workout.',
    BB049:
      'The workout has an alternative of that name already; switch to it with propose_alternative_switch, or pick another name.',
    BB050: 'That alternative is in use already.',
    BB051:
      'That workout or alternative waits for premium: the user can only delete it, or get premium to use it again.',
    BB052:
      'The user has added as many alternatives as their plan allows; they can delete one, or get premium for more.',
    P0002: 'There is no such alternative; take its id from get_workouts.',
    BB009: 'The user has as many workouts as they may have; they can archive one in the app first.',
    BB054: 'Archiving workouts comes with premium.',
    BB057:
      'The exercises of a superset share one rest: give them the same one, or leave it as it is.',
    BB058: "A set's own target does not suit its exercise, or there are more of them than sets.",
    '22023':
      'A change must change something, name each workout once, with all of its changes, and leave a new alternative at least one exercise.',
    '23514': 'The values are out of range, or the macros add up to more than the calories.',
  },
  otherwise: 'The change could not be proposed just now.',
  log: 'A proposal could not be made',
} satisfies Refusals;

/** The most entries one food log proposal changes, as food_log_change() allows. */
export const MAX_FOOD_LOG_CHANGES = 10;

const MEAL = z.enum(Constants.public.Enums.meal);

/** The database's refusals of a food log proposal. */
const FOOD_LOG_REFUSALS = {
  meanings: {
    BB020: `Meals are logged for today and up to ${LOGGABLE_DAYS} days back; an entry on another day, or moved to one, cannot be changed.`,
    BB038: REFUSALS.meanings.BB038,
    BB044: "An entry is not in the user's food log; take the ids from get_meal_log.",
    BB045: 'Each entry may be changed once in a proposal; give all its changes together.',
    '22023': 'Each change must change its entry: another day, meal or grams, or its removal.',
    '23514': 'The grams are out of range.',
  },
  otherwise: 'The change could not be proposed just now.',
  log: 'A food log proposal could not be made',
} satisfies Refusals;

/** The most foods one favourites proposal adds and takes out, as coach_favourites_change() allows. */
const MAX_FAVOURITE_CHANGES = 10;

const PORTION_UNIT = z.enum(Constants.public.Enums.portion_unit);

/** What Bite is told when the user asked for no recipe or favourite in words. */
const NOT_ASKED =
  'The user asked for no change in words. Ask them what to save; a photo never asks for it.';

/** What Bite is told of foods it named that are none the user can log. */
function notFound(names: string[]): string {
  return `Not found in the food library or the user's own foods: ${names.join(', ')}. Search with search_foods and give a name it gave, or tell the user they can add it as their own food in Nutrition, or leave it out.`;
}

/** The database's refusals of a recipe. */
const RECIPE_REFUSALS = {
  meanings: {
    BB028: 'The user has as many recipes as they may; they can delete one in Nutrition.',
    BB029: 'The user has added as many recipes as they may, deleted ones included.',
    BB038: REFUSALS.meanings.BB038,
    BB068:
      'The user has a recipe of that name already: pick another name, or log the one they have.',
    BB070: 'An ingredient is not a food the user can log; search for it again.',
    '22023': `A serving weighs at most ${MAX_SERVING_GRAMS} g: give more servings or fewer grams.`,
    '23514': `A value is out of range: a name of up to ${MAX_RECIPE_NAME} characters, 1 to ${MAX_SERVINGS} servings, up to ${MAX_INGREDIENT_GRAMS} g an ingredient.`,
  },
  otherwise: 'The recipe could not be proposed just now.',
  log: 'A recipe could not be proposed',
} satisfies Refusals;

/** As RECIPE_REFUSALS, of a change to a recipe the user has. */
const RECIPE_CHANGE_REFUSALS = {
  meanings: { ...RECIPE_REFUSALS.meanings, P0002: NO_RECIPE },
  otherwise: 'The change to the recipe could not be proposed just now.',
  log: 'A change to a recipe could not be proposed',
} satisfies Refusals;

/** An ingredient Bite gives: a food by the name search_foods gave, with its grams or portions. */
const RECIPE_INGREDIENT = z
  .object({
    name: FOOD_QUERY.describe('The food, exactly as search_foods named it.'),
    grams: z.number().positive().max(MAX_INGREDIENT_GRAMS).optional(),
    portions: z
      .number()
      .positive()
      .max(100)
      .optional()
      .describe("How many of the food's portion, as search_foods gave it."),
  })
  .refine(({ grams, portions }) => (grams === undefined) !== (portions === undefined), {
    message: 'Each ingredient gives grams or portions, not both',
  });

/**
 * The foods of the ingredients Bite gave, each with its grams and the portion picked, or what it
 * is told: not a recipe, as an ingredient is a food of the library or one of the user's own.
 */
async function recipeIngredients(
  supabase: Client,
  language: Language,
  given: z.infer<typeof RECIPE_INGREDIENT>[],
): Promise<{ ingredients: RecipeIngredient[] } | { error: string }> {
  const foods = await foodsNamed(
    supabase,
    language,
    given.map((i) => i.name),
    (food) => food.recipe_id === null,
  );
  const missing = given.filter((_, index) => !foods[index]).map((i) => i.name);
  if (missing.length) return { error: notFound(missing) };
  const ingredients: RecipeIngredient[] = [];
  for (const [index, { grams, portions }] of given.entries()) {
    const food = foods[index]!;
    if (portions === undefined) {
      ingredients.push({ food, grams: tenth(grams!) });
    } else if (food.portion_unit && food.portion_grams) {
      // The count as it is kept, and the grams of that count, so that the two agree.
      const count = tenth(portions);
      ingredients.push({
        food,
        grams: tenth(count * food.portion_grams),
        portion: { unit: food.portion_unit, count },
      });
    } else {
      return { error: `${food.name} has no portion: give its grams.` };
    }
  }
  return { ingredients };
}

/** The database's refusals of a change to the favourites. */
const FAVOURITE_REFUSALS = {
  meanings: {
    BB027: 'The user has as many favourites as they may; they can take some out first.',
    BB038: REFUSALS.meanings.BB038,
    BB069: 'A food to add is a favourite already, or one to take out is not one; search again.',
    BB070: 'A food is not one the user can log; search for it again.',
  },
  otherwise: 'The change could not be proposed just now.',
  log: 'A favourites change could not be proposed',
} satisfies Refusals;

/** The database's refusals of a weight proposal. */
const WEIGHT_REFUSALS = {
  meanings: {
    BB038: REFUSALS.meanings.BB038,
    '22023': 'Only a weight for today can be logged.',
    '23514': 'The weight is out of range.',
  },
  otherwise: 'The weight could not be proposed just now.',
  log: 'A weight proposal could not be made',
} satisfies Refusals;

/** The database's refusals of a measurements proposal. */
const MEASUREMENT_REFUSALS = {
  meanings: {
    BB038: REFUSALS.meanings.BB038,
    '22023': 'Give at least one measurement, each a number.',
    '23514': 'A length is 10 to 250 cm (4 to 98 in), and body fat 2 to 75 %.',
    '22003': 'A length is 10 to 250 cm (4 to 98 in), and body fat 2 to 75 %.',
  },
  otherwise: 'The measurements could not be proposed just now.',
  log: 'A measurements proposal could not be made',
} satisfies Refusals;

/** The database's refusals of a meal card. */
const MEAL_REFUSALS = {
  meanings: {
    BB020: `Meals are logged for today and up to ${LOGGABLE_DAYS} days back.`,
    BB021: 'That day has as many entries as it may have.',
    BB024: NO_MORE_OWN_FOODS,
    BB026: NO_MORE_OWN_FOODS,
    BB038: 'The user has had too many meal cards today; ask them to log it in Nutrition.',
    '23514': 'A value is out of range.',
  },
  otherwise: 'The meal card could not be made just now.',
  log: 'A meal card could not be made',
} satisfies Refusals;

/** The longest a note and the reason it was archived may be, as `coach_notes` checks them. */
const MAX_NOTE_LENGTH = 200;

/** The database's refusals of a note. */
const NOTE_REFUSALS = {
  meanings: {
    BB046:
      'The notebook has as many notes in use as it may: change or archive one that no longer holds instead, or tell the user.',
    BB047:
      'The notebook keeps as many notes as it may; tell the user they can remove past ones in it.',
    BB048:
      'As many notes as may be wait for the user to say yes on their cards; ask for no more until they decide.',
    '23514': `A note has text, of up to ${MAX_NOTE_LENGTH} characters, and an archived one says why.`,
  },
  otherwise: 'The note could not be kept just now.',
  log: 'A note could not be kept',
} satisfies Refusals;

/** What Bite is told of a note it cannot change. */
const NO_NOTE = 'There is no such note in use; take its id from the snapshot.';

/** Why a change to a note could not be proposed. */
const NOTE_PROPOSAL_REFUSALS = {
  meanings: {
    BB038: REFUSALS.meanings.BB038,
    P0002: NO_NOTE,
    '23514': NOTE_REFUSALS.meanings['23514'],
  },
  otherwise: 'The change could not be proposed just now.',
  log: 'A note change could not be proposed',
} satisfies Refusals;

const NOTE_ID = z.number().int().positive().describe("The note's id, as the snapshot lists it.");
const NOTE_CATEGORY = z.enum(Constants.public.Enums.coach_note_category);
const NOTE_TEXT = z
  .string()
  .trim()
  .min(1)
  .max(MAX_NOTE_LENGTH)
  .describe("One fact, in the user's language, as they would say it: 'Allergic to walnuts'.");

/** The longest Bite waits to ask again whether a note still holds. */
const MAX_REVIEW_DAYS = 180;

/** Why a day to ask again on is refused: one is after today and within `MAX_REVIEW_DAYS`. */
function reviewRefusal(day: string | null | undefined, today: string) {
  if (!day) return undefined;
  return day > today && day <= addDays(today, MAX_REVIEW_DAYS)
    ? undefined
    : { error: `A day to ask again is after today and within ${MAX_REVIEW_DAYS} days.` };
}

const NOTE_COLUMNS = 'id, category, text';

const tool = <A extends z.ZodType>(definition: CoachTool<A, ToolContext>) => defineTool(definition);

const TOOLS = [
  ...READ_TOOLS,
  workoutChangeTool(false),
  workoutChangeTool(true),
  tool({
    name: 'propose_alternative',
    proposes: 'alternative',
    description: `Proposes a new alternative of one of the user's workouts for a while, as for pain, an injury, travel or a gym closed: the version in use with exercises swapped, removed or added, put in use when the user applies it. The workout's other alternatives stay as they are, to switch back to. It changes nothing itself. Name it in the user's language, in at most ${ALTERNATIVE_NAME_LENGTH} characters, as no alternative of the workout is named. When the workout has no alternatives yet, name the version in use now too (currentName), as Gym. ${EDIT_SUPERSETS} Take the ids as for propose_workout_change`,
    args: z.object({
      workoutId: z.number().int().positive(),
      name: ALTERNATIVE_NAME.describe("The new alternative's name, as Knee-safe or Hotel."),
      currentName: ALTERNATIVE_NAME.optional().describe(
        'A name for the version in use now, when it has none.',
      ),
      ...EDIT,
    }),
    run: async (args, { supabase, language, today, threadId }) => {
      const found = await workoutForCard(supabase, args.workoutId);
      if (found.error) throw found.error;
      const workout = found.data;
      if (!workout) return { error: REFUSALS.meanings.BB006 };
      const names = await editNames(supabase, language, [args]);
      if (typeof names === 'string') return { error: names };
      const proposed = await supabase.rpc('propose_coach_alternative', {
        thread_id: threadId,
        workout_id: args.workoutId,
        name: args.name,
        // None is blank, which the database leaves out, as it does for a version in use that
        // has a name.
        current_name: args.currentName ?? '',
        edit: editOf(args),
        today,
      });
      if (proposed.error) return refused(proposed.error, REFUSALS);
      // The alternative it is made from, as applying names it, which the database gives.
      const made = proposed.data as Pick<AlternativeCard, 'id' | 'from'>;
      const proposal: ProposalCard = {
        kind: 'alternative',
        id: made.id,
        workout: { name: workout.name, type: workout.type },
        from: made.from,
        to: args.name,
        ...changesOf(args, names),
      };
      return { proposal };
    },
  }),
  tool({
    name: 'propose_alternative_switch',
    proposes: 'alternative_switch',
    description:
      "Proposes putting another alternative of one of the user's workouts in use, as the usual one again once the user is better. The one in use now is kept, to switch to again. It changes nothing itself. Take the alternative's id from get_workouts.",
    args: z.object({ alternativeId: z.number().int().positive() }),
    run: async ({ alternativeId }, { supabase, language, today, threadId }) => {
      const found = await supabase
        .from('workout_alternatives')
        .select('exercises, workouts!inner (name, type)')
        .eq('id', alternativeId)
        .eq('workouts.active', true)
        .maybeSingle();
      if (found.error) throw found.error;
      const next = found.data;
      if (!next) return { error: REFUSALS.meanings.P0002 };
      const workout = next.workouts;
      // Named before proposing, so that a proposal is never left without its card: the exercises
      // that may come back are the alternative's.
      const names = await exerciseNames(
        supabase,
        language,
        kept(next.exercises).map((e) => e.exerciseId),
      );
      const proposed = await supabase.rpc('propose_coach_alternative_switch', {
        thread_id: threadId,
        alternative_id: alternativeId,
        today,
      });
      if (proposed.error) return refused(proposed.error, REFUSALS);
      // What applying switches between, as the database read it for the proposal.
      // The exercises that come back by their ids, which the card names.
      const made = proposed.data as Omit<SwitchCard, 'kind' | 'workout'>;
      const proposal: ProposalCard = {
        kind: 'alternative_switch',
        id: made.id,
        workout: { name: workout.name, type: workout.type },
        from: made.from,
        to: made.to,
        back: made.back.map((id) => names.get(id) ?? id),
        empty: made.empty,
      };
      return { proposal };
    },
  }),
  tool({
    name: 'propose_targets_change',
    proposes: 'targets',
    description:
      "Proposes new daily calories and macros as the user's own targets, which the user applies or keeps as they are; it changes nothing itself. They count from today. Never under the calorie floor, and protein × 4 + carbs × 4 + fat × 9 must not exceed the calories. " +
      `${BACK_TO_CALCULATED_TARGETS}: tell them so.`,
    args: z.object({
      calories: z.number().int().min(800).max(6000),
      proteinG: z.number().int().min(0),
      carbsG: z.number().int().min(0),
      fatG: z.number().int().min(0),
    }),
    run: async (targets, { supabase, today, threadId }) => {
      const [current, proposed] = await Promise.all([
        supabase.rpc('my_nutrition_targets'),
        supabase.rpc('propose_coach_change', {
          thread_id: threadId,
          kind: 'targets',
          change: targets,
          today,
        }),
      ]);
      if (proposed.error) return refused(proposed.error, REFUSALS);
      // The targets in use, as the user sees them now; none before the onboarding is saved, and
      // left out when they cannot be read, so that the card does not say there were none.
      if (current.error) logError('Could not read the targets in use for a card', current.error);
      const now = current.data;
      const from: DayTargets<number | null> | null | undefined = current.error
        ? undefined
        : now?.calories != null
          ? {
              calories: now.calories,
              proteinG: now.protein_g,
              carbsG: now.carbs_g,
              fatG: now.fat_g,
            }
          : null;
      const proposal: ProposalCard = {
        kind: 'targets',
        id: proposed.data,
        ...(from !== undefined && { from }),
        to: targets,
      };
      return { proposal };
    },
  }),
  // Changes to the food log (ADR 0068), which only the user's words ask for.
  tool({
    name: 'propose_food_log_change',
    proposes: 'food_log',
    description:
      "Proposes changes to entries of the user's food log, which the user applies or keeps as it is; it changes nothing itself. Each change moves an entry to another meal or day, changes its grams, or removes it. Take the entries' ids from get_meal_log.",
    args: z.object({
      changes: z
        .array(
          z
            .object({
              entryId: z.number().int().positive().describe("The entry's id from get_meal_log."),
              day: DAY.optional().describe(
                `The day to move it to, YYYY-MM-DD, today or up to ${LOGGABLE_DAYS} days back.`,
              ),
              meal: MEAL.optional().describe('The meal to move it to.'),
              grams: z.number().positive().max(5000).optional().describe('What the user ate.'),
              remove: z
                .boolean()
                .optional()
                .describe('True when the user did not eat it; then nothing else.'),
            })
            .refine(
              ({ day, meal, grams, remove }) =>
                remove
                  ? day === undefined && meal === undefined && grams === undefined
                  : day !== undefined || meal !== undefined || grams !== undefined,
              {
                message: 'Each change gives a day, a meal or grams, or only remove: true',
              },
            ),
        )
        .min(1)
        .max(MAX_FOOD_LOG_CHANGES)
        .refine((changes) => new Set(changes.map((c) => c.entryId)).size === changes.length, {
          message: 'Each entry once; give all its changes together',
        }),
    }),
    run: async ({ changes }, { supabase, language, today, threadId, hasText }) => {
      if (!hasText) {
        return {
          error:
            'The user asked for no change in words. Ask them what to change; a photo never asks for it.',
        };
      }
      const proposed = await supabase.rpc('propose_coach_change', {
        thread_id: threadId,
        kind: 'food_log',
        change: {
          changes: changes.map(({ entryId, day, meal, grams, remove }) =>
            remove ? { entryId, remove: true } : { entryId, day, meal, grams },
          ),
        },
        today,
      });
      if (proposed.error) return refused(proposed.error, FOOD_LOG_REFUSALS);
      // The card shows what the database kept, which applying sets, rather than what Bite asked for
      // or an entry read before: the entries may have changed meanwhile. The user reads their own
      // proposals and entries.
      const [stored, named] = await Promise.all([
        storedProposal<{ changes: StoredFoodLogChange[] }, StoredFoodLogEntry[]>(
          supabase,
          proposed.data,
        ),
        supabase
          .from('meal_entries')
          .select(`id, ${ENTRY_FOOD}`)
          .in(
            'id',
            changes.map((c) => c.entryId),
          ),
      ]);
      const entries = read(named);
      const name = await entryNames(supabase, language, entries);
      const names = new Map(entries.map((entry) => [entry.id, name(entry)]));
      const { change, before } = stored;
      const proposal: ProposalCard = {
        kind: 'food_log',
        id: proposed.data,
        changes: change.changes.map((c): FoodLogChange => {
          const was = before.find((entry) => entry.id === c.entryId)!;
          return {
            food: names.get(c.entryId) ?? '',
            from: foodLogEntry(was, was),
            ...(!c.remove && { to: foodLogEntry(c, was) }),
          };
        }),
      };
      return { proposal };
    },
  }),
  tool({
    name: 'log_meal_card',
    description:
      'Shows the user a card of a meal they ate, which they add to their food log with a tap; it logs nothing itself. Each item is matched to the food library by its searchName, as a meal photo in the app is.',
    args: z.object({
      meal: z
        .enum(Constants.public.Enums.meal)
        .optional()
        .describe('The meal the user named; leave it out otherwise, and the time of day decides.'),
      day: DAY.optional().describe(
        `The day it was eaten, YYYY-MM-DD, today or up to ${LOGGABLE_DAYS} days back; today when left out.`,
      ),
      items: z.array(ModelItem).min(1).max(MAX_ESTIMATE_ITEMS),
      note: z
        .string()
        .trim()
        .max(200)
        .optional()
        .catch(undefined)
        .describe("One short line about the meal, in the user's language; never judge it."),
    }),
    run: async ({ meal, day, items, note }, { supabase, language, today, threadId, localTime }) => {
      const eatenOn = day ?? today;
      if (eatenOn > today || eatenOn < addDays(today, -LOGGABLE_DAYS)) {
        return { error: MEAL_REFUSALS.meanings.BB020 };
      }
      // As the user, so that only their own foods are found.
      const matched = await matchItems(supabase, language, items);
      const eaten = meal ?? mealAt(localTime);
      const added = await supabase.rpc('add_coach_meal_card', {
        thread_id: threadId,
        day: eatenOn,
        meal: eaten,
        items: matched.map(logItemOf),
      });
      if (added.error) return refused(added.error, MEAL_REFUSALS);
      const mealCard: MealCard = {
        id: added.data,
        day: eatenOn,
        meal: eaten,
        items: matched,
        ...(note && { note }),
      };
      return { mealCard };
    },
  }),
  // A new recipe and changes to the favourites (ADR 0172), which only the user's words ask for.
  tool({
    name: 'propose_recipe',
    proposes: 'recipe',
    description:
      "Proposes saving a dish as one of the user's recipes, which the user saves with a tap; it saves nothing itself. Give each ingredient by the name search_foods gave for it, with its grams or a number of its portions.",
    args: z.object({
      name: z
        .string()
        .trim()
        .min(1)
        .max(MAX_RECIPE_NAME)
        .describe("The dish's name, in the user's language."),
      servings: z.number().int().min(1).max(MAX_SERVINGS).describe('How many servings it makes.'),
      servingUnit: PORTION_UNIT.describe('What a serving is, such as a bowl or a plate.'),
      ingredients: z.array(RECIPE_INGREDIENT).min(1).max(MAX_INGREDIENTS),
    }),
    run: async (recipe, { supabase, language, threadId, today, hasText }) => {
      if (!hasText) return { error: NOT_ASKED };
      const resolved = await recipeIngredients(supabase, language, recipe.ingredients);
      if ('error' in resolved) return resolved;
      const { ingredients } = resolved;
      const proposed = await supabase.rpc('propose_coach_change', {
        thread_id: threadId,
        kind: 'recipe',
        change: {
          name: recipe.name,
          servings: recipe.servings,
          servingUnit: recipe.servingUnit,
          ingredients: ingredients.map(({ food, ...rest }) =>
            ingredientChange({ food: foodIdOf(food), ...rest }),
          ),
        },
        today,
      });
      if (proposed.error) return refused(proposed.error, RECIPE_REFUSALS);
      return { proposal: recipeCard(proposed.data, recipe, ingredients) };
    },
  }),
  tool({
    name: 'propose_favourites',
    proposes: 'favourites',
    description:
      "Proposes adding foods to the user's favourites and taking foods out of them, which the user applies with a tap; it changes nothing itself. Name each food exactly as search_foods named it; it marks the favourites.",
    args: z
      .object({
        add: z.array(FOOD_QUERY).max(MAX_FAVOURITE_CHANGES).optional(),
        remove: z.array(FOOD_QUERY).max(MAX_FAVOURITE_CHANGES).optional(),
      })
      .refine(
        ({ add = [], remove = [] }) =>
          add.length + remove.length >= 1 && add.length + remove.length <= MAX_FAVOURITE_CHANGES,
        { message: `Name 1 to ${MAX_FAVOURITE_CHANGES} foods in all` },
      ),
    run: async ({ add = [], remove = [] }, { supabase, language, threadId, today, hasText }) => {
      if (!hasText) return { error: NOT_ASKED };
      const [added, favourites] = await Promise.all([
        foodsNamed(supabase, language, add),
        favouriteFoods(supabase, language),
      ]);
      const missing = add.filter((_, index) => !added[index]);
      if (missing.length) return { error: notFound(missing) };
      const removed = remove.map((name) =>
        favourites.find((food) => nameKey(food.name) === nameKey(name)),
      );
      const notFavourites = remove.filter((_, index) => !removed[index]);
      if (notFavourites.length) {
        return { error: `Not among the user's favourites: ${notFavourites.join(', ')}.` };
      }
      const already = added.filter((food) => favourites.some((f) => isSameFood(f, food!)));
      if (already.length) {
        const names = already.map((food) => food!.name).join(', ');
        return { error: `Favourites already: ${names}. Leave them out.` };
      }
      const foods = [
        ...added.map((food) => ({ food: food!, add: true })),
        ...removed.map((food) => ({ food: food!, add: false })),
      ];
      if (new Set(foods.map(({ food }) => JSON.stringify(foodIdOf(food)))).size < foods.length) {
        return { error: 'Name each food once.' };
      }
      const proposed = await supabase.rpc('propose_coach_change', {
        thread_id: threadId,
        kind: 'favourites',
        change: {
          add: added.map((food) => foodIdOf(food!)),
          remove: removed.map((food) => foodIdOf(food!)),
        },
        today,
      });
      if (proposed.error) return refused(proposed.error, FAVOURITE_REFUSALS);
      const proposal: ProposalCard = {
        kind: 'favourites',
        id: proposed.data,
        foods: foods.map(({ food, add }) => favouriteOf(food, add)),
      };
      return { proposal };
    },
  }),
  tool({
    name: 'save_note',
    description:
      "Saves a lasting fact about the user to Bite's notebook, which every answer then reads: an allergy, a health condition, an injury, their gear or training, food they eat or avoid, a goal, their routine. When the user has saving from chats off, it asks them first with a card.",
    args: z.object({
      category: NOTE_CATEGORY,
      text: NOTE_TEXT,
      reviewOn: DAY.optional().describe(
        'For what may pass, as an injury: the day to ask again whether it still holds, YYYY-MM-DD.',
      ),
    }),
    run: async ({ category, text, reviewOn }, { supabase, today, threadId, savesNotes }) => {
      const wrongDay = reviewRefusal(reviewOn, today);
      if (wrongDay) return wrongDay;
      // A note the notebook holds already, in use or waiting for the user's yes, is not saved
      // again: Bite does so now and then, though told not to.
      const held = await supabase
        .from('coach_notes')
        .select('id')
        .is('archived_at', null)
        .ilike(
          'text',
          text.replace(/[\\%_]/g, (c) => `\\${c}`),
        )
        .limit(1)
        .maybeSingle();
      if (held.error) return refused(held.error, NOTE_REFUSALS);
      if (held.data) return { error: `The notebook holds this already, as #${held.data.id}.` };
      // As the snapshot told Bite; unknown, it asks first: a note is never kept against the
      // user's choice.
      const asked = savesNotes !== true;
      const saved = await supabase
        .from('coach_notes')
        .insert({
          category,
          text,
          source: 'chat',
          thread_id: threadId,
          asked,
          review_on: reviewOn ?? null,
        })
        .select(NOTE_COLUMNS)
        .single();
      if (saved.error) return refused(saved.error, NOTE_REFUSALS);
      const note: NoteCard = { ...saved.data, action: asked ? 'asked' : 'saved' };
      return { note };
    },
  }),
  tool({
    name: 'update_note',
    proposes: 'note',
    description:
      'Proposes changing a note in the notebook that no longer says it right, as when the user corrects it or an injury is better but not gone, or moving or clearing the day to ask again. The user applies it on its card; it changes nothing itself.',
    args: z
      .object({
        id: NOTE_ID,
        category: NOTE_CATEGORY.optional(),
        text: NOTE_TEXT.optional(),
        reviewOn: DAY.nullable()
          .optional()
          .describe('The new day to ask again, YYYY-MM-DD, or null for none.'),
      })
      .refine((args) => args.category || args.text || args.reviewOn !== undefined, {
        message: 'Give what to change: the category, the text or the day to ask again.',
      }),
    run: async ({ id, category, text, reviewOn }, { supabase, today, threadId }) => {
      const wrongDay = reviewRefusal(reviewOn, today);
      if (wrongDay) return wrongDay;
      const change = {
        id,
        ...(category && { category }),
        ...(text && { text }),
        ...(reviewOn !== undefined && { reviewOn }),
      };
      const proposed = await supabase.rpc('propose_coach_change', {
        thread_id: threadId,
        kind: 'note',
        change,
        today,
      });
      if (proposed.error) return refused(proposed.error, NOTE_PROPOSAL_REFUSALS);
      // As the database kept it, which applying sets: with what a proposal it replaced changed.
      const { change: kept, before } = await storedProposal<Partial<CardNote>, CardNote>(
        supabase,
        proposed.data,
      );
      const proposal: ProposalCard = {
        kind: 'note',
        id: proposed.data,
        from: { category: before.category, text: before.text, reviewOn: before.reviewOn },
        to: {
          category: kept.category ?? before.category,
          text: kept.text ?? before.text,
          reviewOn: kept.reviewOn === undefined ? before.reviewOn : kept.reviewOn,
        },
      };
      return { proposal };
    },
  }),
  tool({
    name: 'archive_note',
    proposes: 'note_archive',
    description:
      'Proposes moving a note that no longer holds to past notes, which answers leave out, as an injury that healed or a goal whose date has passed. The user applies it on its card, and can restore the note later; it changes nothing itself.',
    args: z.object({
      id: NOTE_ID,
      reason: z
        .string()
        .trim()
        .min(1)
        .max(MAX_NOTE_LENGTH)
        .describe("Why it no longer holds, in the user's language: 'The knee is fine again'."),
    }),
    run: async ({ id, reason }, { supabase, today, threadId }) => {
      const proposed = await supabase.rpc('propose_coach_change', {
        thread_id: threadId,
        kind: 'note_archive',
        change: { id, reason },
        today,
      });
      if (proposed.error) return refused(proposed.error, NOTE_PROPOSAL_REFUSALS);
      const { before } = await storedProposal<unknown, CardNote>(supabase, proposed.data);
      const proposal: ProposalCard = {
        kind: 'note_archive',
        id: proposed.data,
        category: before.category,
        text: before.text,
        reason,
      };
      return { proposal };
    },
  }),
  // What a connected assistant changes too (ADR 0211), for builds that show these cards.
  tool({
    name: 'propose_weight_log',
    proposes: 'weight',
    needs: 'weight',
    description:
      "Proposes logging the user's body weight today, in place of one logged today already, which the user applies; it changes nothing itself. Give it in kg or lb, as the user said it.",
    args: z.object({
      weight: z.number().positive().max(1000),
      unit: z.enum(['kg', 'lb']).describe('The unit the weight is in.'),
    }),
    run: async ({ weight, unit }, { supabase, today, threadId }) => {
      const weightKg = bodyWeightToKg(unit, weight);
      const [proposed, last] = await Promise.all([
        supabase.rpc('propose_coach_change', {
          thread_id: threadId,
          kind: 'weight',
          change: { weightKg },
          today,
        }),
        supabase
          .from('weight_entries')
          .select('weight_kg, measured_on')
          .lt('measured_on', today)
          .order('measured_on', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
      if (proposed.error) return refused(proposed.error, WEIGHT_REFUSALS);
      if (last.error) logError('Could not read the last weight for a card', last.error);
      const proposal: ProposalCard = {
        kind: 'weight',
        id: proposed.data,
        weightKg,
        day: today,
        last: last.data ? { weightKg: last.data.weight_kg, day: last.data.measured_on } : null,
      };
      return { proposal };
    },
  }),
  tool({
    name: 'propose_measurements_log',
    proposes: 'measurements',
    needs: 'measurements',
    description:
      "Proposes logging the user's body measurements today, each in place of the one of its kind logged today already, which the user applies; it changes nothing itself, and the kinds left out keep their last value. Give the lengths in cm or in, as the user said them, and body fat in percent only when they measured it; left out, it is estimated from the waist, neck and height.",
    args: MEASUREMENT_ARGS,
    run: async (args, { supabase, today, threadId }) => {
      const values = measurementValues(args);
      const kinds = Object.keys(values) as MeasurementKind[];
      const [proposed, earlier, bodyFat, bodyFatBefore] = await Promise.all([
        supabase.rpc('propose_coach_change', {
          thread_id: threadId,
          kind: 'measurements',
          change: { values },
          today,
        }),
        supabase
          .from('body_measurements')
          .select('kind, value, measured_on')
          .in('kind', kinds)
          .lt('measured_on', today)
          .order('measured_on', { ascending: false }),
        // Body fat as the card makes it, when it is estimated: what the day's values give.
        'body_fat' in values
          ? Promise.resolve({ data: null, error: null })
          : supabase.rpc('body_fat_preview', { day: today, lengths: values }).maybeSingle(),
        // The latest day before today only, as a long history passes the rows a read gives.
        supabase
          .rpc('body_fat_days', { from_day: '1900-01-01', to_day: addDays(today, -1) })
          .order('day', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
      if (proposed.error) return refused(proposed.error, MEASUREMENT_REFUSALS);
      if (earlier.error) logError('Could not read the last measurements for a card', earlier.error);
      if (bodyFat.error) logError('Could not estimate the body fat for a card', bodyFat.error);
      if (bodyFatBefore.error) {
        logError('Could not read the last body fat for a card', bodyFatBefore.error);
      }
      const lastOf = (kind: MeasurementKind) => {
        const row = earlier.data?.find((r) => r.kind === kind);
        return row ? { value: row.value, day: row.measured_on } : null;
      };
      const proposal: ProposalCard = {
        kind: 'measurements',
        id: proposed.data,
        day: today,
        values: kinds.map((kind) => ({ kind, value: values[kind]!, last: lastOf(kind) })),
        bodyFat:
          bodyFat.data?.estimated === true
            ? { value: bodyFat.data.value, last: bodyFatBefore.data?.value ?? null }
            : null,
      };
      return { proposal };
    },
  }),
  tool({
    name: 'propose_new_workout',
    proposes: 'new_workout',
    needs: 'new_workout',
    description:
      "Proposes a new workout for the user's plan, which the user adds; it changes nothing itself. Give its name, weekdays and exercises in order, each with its id from search_exercises, its sets, the target search_exercises names for it, and its rest, which is none for a distance and 90 seconds otherwise when left out. The plan's limits hold.",
    args: z.object({
      name: WORKOUT_NAME,
      weekdays: WEEKDAYS,
      exercises: z
        .array(
          z.object({
            exerciseId: z.string().min(1).describe("The exercise's id, from search_exercises."),
            sets: SETS,
            target: TARGET,
            restSeconds: REST_SECONDS.optional(),
          }),
        )
        .min(1)
        .max(20),
    }),
    run: async ({ name, weekdays, exercises }, { supabase, language, today, threadId }) => {
      const ids = exercises.map((e) => e.exerciseId);
      const names = await exerciseNames(supabase, language, ids);
      const unknown = ids.find((id) => !names.has(id));
      if (unknown)
        return { error: `There is no exercise ${unknown}; find it with search_exercises.` };
      const workout = await withDefaultRests(supabase, exercises);
      const proposed = await supabase.rpc('propose_coach_change', {
        thread_id: threadId,
        kind: 'new_workout',
        change: { name, weekdays, exercises: workout },
        today,
      });
      if (proposed.error) return refused(proposed.error, REFUSALS);
      const proposal: ProposalCard = {
        kind: 'new_workout',
        id: proposed.data,
        name,
        weekdays,
        exercises: workout.map((e) => ({
          name: names.get(e.exerciseId) ?? e.exerciseId,
          sets: e.sets,
          target: e.target,
          restSeconds: e.restSeconds,
        })),
      };
      return { proposal };
    },
  }),
  tool({
    name: 'propose_workout_archive',
    proposes: 'workout_archive',
    needs: 'workout_archive',
    description:
      "Proposes taking one of the user's workouts out of their plan to the archive, which the user applies; its history stays, and the user can bring it back in the app. A workout is never deleted. Archiving comes with premium. Take its id from get_workouts.",
    args: z.object({ workoutId: z.number().int().positive() }),
    run: async ({ workoutId }, { supabase, today, threadId }) => {
      const found = await workoutForCard(supabase, workoutId);
      if (found.error) throw found.error;
      const workout = found.data;
      if (!workout) return { error: REFUSALS.meanings.BB006 };
      const proposed = await supabase.rpc('propose_coach_change', {
        thread_id: threadId,
        kind: 'workout_archive',
        change: { workoutId },
        today,
      });
      if (proposed.error) return refused(proposed.error, REFUSALS);
      const proposal: ProposalCard = {
        kind: 'workout_archive',
        id: proposed.data,
        workout: { name: workout.name, type: workout.type },
      };
      return { proposal };
    },
  }),
  tool({
    name: 'propose_recipe_change',
    proposes: 'recipe_change',
    needs: 'recipe_change',
    description:
      "Proposes changing one of the user's recipes, by the ref search_foods gave it, which the user applies; it changes nothing itself. Read it with get_recipe first. Give only what changes: its name, its servings and what a serving is, or its ingredients, given whole in place of the ones it has, each by the name search_foods gave for it, with its grams or a number of its portions. Meals logged with it before keep their values. A recipe is never deleted.",
    args: z
      .object({
        recipe: z.string().describe('The recipe\'s ref from search_foods, as "recipe:12".'),
        name: z.string().trim().min(1).max(MAX_RECIPE_NAME).optional(),
        servings: z.number().int().min(1).max(MAX_SERVINGS).optional(),
        servingUnit: PORTION_UNIT.optional(),
        ingredients: z
          .array(RECIPE_INGREDIENT)
          .min(1)
          .max(MAX_INGREDIENTS)
          .optional()
          .describe('Every ingredient the recipe will have, in order.'),
      })
      .refine(namesARecipeChange, { message: NAME_A_RECIPE_CHANGE }),
    run: async (
      { recipe: ref, ingredients: given, ...change },
      { supabase, language, threadId, today, hasText },
    ) => {
      if (!hasText) return { error: NOT_ASKED };
      const recipe = await recipeOfRef(supabase, language, ref);
      if (!recipe) return { error: NO_RECIPE };
      let ingredients: CardRecipeIngredient[] = recipe.ingredients;
      if (given) {
        // One the recipe has keeps its food, found by its name there, as a food the user deleted
        // since is found by no search.
        const had = new Map(recipe.ingredients.map((i) => [nameKey(i.name), i]));
        const keptOf = (i: (typeof given)[number]) => {
          const stored = had.get(nameKey(i.name));
          if (!stored) return undefined;
          if (i.grams !== undefined)
            return { ...stored, grams: tenth(i.grams), portion: undefined };
          if (!stored.portion) return undefined;
          const count = tenth(i.portions!);
          return {
            ...stored,
            grams: tenth((count * stored.grams) / stored.portion.count),
            portion: { unit: stored.portion.unit, count },
          };
        };
        const kept = given.map(keptOf);
        const resolved = await recipeIngredients(
          supabase,
          language,
          given.filter((_, index) => !kept[index]),
        );
        if ('error' in resolved) return resolved;
        const found = resolved.ingredients.map(({ food, grams, portion }) => ({
          food: foodIdOf(food),
          name: food.name,
          grams,
          ...(portion && { portion }),
          per100g: per100Of(food),
        }));
        ingredients = kept.map((stored) => stored ?? found.shift()!);
      }
      const proposed = await supabase.rpc('propose_coach_change', {
        thread_id: threadId,
        kind: 'recipe_change',
        change: recipeChangeOf(recipe, change, ingredients),
        today,
      });
      if (proposed.error) return refused(proposed.error, RECIPE_CHANGE_REFUSALS);
      return { proposal: recipeChangeCard(proposed.data, recipe, change, ingredients) };
    },
  }),
];

/**
 * The proposal `id` as the database kept it: the change applying sets, and what it replaces, which
 * the user reads as their own proposal.
 */
async function storedProposal<Change, Before>(
  supabase: Client,
  id: number,
): Promise<{ change: Change; before: Before }> {
  const stored = await supabase
    .from('coach_proposals')
    .select('change, before')
    .eq('id', id)
    .single();
  if (stored.error) throw stored.error;
  return stored.data as unknown as { change: Change; before: Before };
}

/** The kinds of proposal the tools offered to Bite make. */
export const PROPOSAL_KINDS = [...new Set(TOOLS.flatMap((t) => (t.proposes ? [t.proposes] : [])))];

/**
 * The tools offered for a build that shows `cards` (ADR 0211): one that needs a card only when it
 * shows it, in place of the one of the same name without.
 */
export function offeredTools(cards: ReadonlySet<CardFeature> = new Set()) {
  return TOOLS.filter((t) =>
    t.needs
      ? cards.has(t.needs)
      : !TOOLS.some((other) => other.name === t.name && other.needs && cards.has(other.needs)),
  );
}

/** The tools that make a card: those that propose a change, and the meal card's. */
export const CARD_TOOLS: string[] = TOOLS.flatMap((t) =>
  t.proposes || t.name === 'log_meal_card' ? [t.name] : [],
);

/** The tools offered for a build that shows `cards`, their arguments as JSON Schema. */
export function toolDefinitions(cards?: ReadonlySet<CardFeature>): Tool[] {
  return offeredTools(cards).map(({ name, description, args }) => {
    const { $schema: _, ...parameters } = z.toJSONSchema(args, { io: 'input' });
    return { name, description, parameters };
  });
}

/**
 * Runs a tool the model called. A tool that does not exist or whose arguments are wrong says so
 * in its result, for the model to correct, rather than failing the answer.
 */
export async function runTool(name: string, args: unknown, context: ToolContext): Promise<unknown> {
  const tool = offeredTools(context.cards).find((t) => t.name === name);
  if (!tool) return { error: `There is no tool ${name}.` };
  try {
    return await tool.call(args, context);
  } catch (error) {
    logError(`The tool ${name} failed`, error);
    return { error: 'The data could not be read just now.' };
  }
}

/** A change as food_log_change() keeps it, everything filled in. */
type StoredFoodLogChange =
  | { entryId: number; remove: true }
  | { entryId: number; remove?: undefined; day: string; meal: FoodLogEntry['meal']; grams: number };

/** An entry as a proposal's `before` keeps it. */
type StoredFoodLogEntry = {
  id: number;
  day: string;
  meal: FoodLogEntry['meal'];
  grams: number;
  kcal_per_100g: number;
};

/**
 * An entry on `at`'s day and meal and at its grams, with what it adds at `entry`'s values per
 * 100 g, rounded as the entry's own `kcal` is.
 */
function foodLogEntry(
  at: { day: string; meal: FoodLogEntry['meal']; grams: number },
  entry: StoredFoodLogEntry,
): FoodLogEntry {
  return {
    day: at.day,
    meal: at.meal,
    grams: at.grams,
    kcal: Math.round((at.grams * entry.kcal_per_100g) / 10) / 10,
  };
}

/** An edit as edited_workout_exercises() takes it. */
function editOf({ swaps = [], remove = [], add = [] }: Edit) {
  return {
    swaps: swaps.map(({ replace, with: put, sets, target }) => ({
      replace,
      with: put,
      sets,
      target,
    })),
    remove: remove.map((e) => e.exerciseId),
    add: add.map(({ exerciseId, sets, target }) => ({
      exerciseId,
      sets,
      target,
    })),
  };
}

/**
 * The names of the exercises `edits` name, which also finds a new one that does not exist, so that
 * a proposal is never left without its card; what to tell the model when one does not.
 */
async function editNames(
  supabase: Client,
  language: Language,
  edits: (Edit & Partial<Settings>)[],
): Promise<Map<string, string> | string> {
  const incoming = edits.flatMap(({ swaps = [], add = [] }) => [
    ...swaps.map((swap) => swap.with),
    ...add.map((e) => e.exerciseId),
  ]);
  const names = await exerciseNames(supabase, language, [
    ...incoming,
    ...edits.flatMap(({ swaps = [], remove = [], adjust = [] }) => [
      ...swaps.map((swap) => swap.replace),
      ...remove.map((e) => e.exerciseId),
      ...adjust.map((a) => a.exerciseId),
    ]),
  ]);
  const unknown = incoming.find((id) => !names.has(id));
  return unknown ? `There is no exercise ${unknown}; find it with search_exercises.` : names;
}

/**
 * Bite's tool that proposes changes to workouts: their exercises, and with `settings`, for builds
 * that show it (ADR 0211), their name, weekdays and the exercises they keep.
 */
function workoutChangeTool(settings: boolean) {
  const edit = settings ? { ...EDIT, ...SETTINGS } : EDIT;
  return tool({
    name: 'propose_workout_change',
    proposes: 'workouts',
    ...(settings && { needs: 'workout_settings' as const }),
    description: `Proposes lasting changes to 1 to 3 of the user's workouts in one card: ${
      settings
        ? "a workout's name and weekdays, the sets, rep range, rest and the user's own set targets of an exercise it keeps, and exercises swapped in place, removed, or added at the end; what it does not name stays as it is."
        : 'exercises swapped in place, removed, or added at the end, the rest of each workout as it is.'
    } ${EDIT_SUPERSETS}${
      settings ? ' A rest given to an exercise of a superset goes to all of it.' : ''
    } The user applies all of it or keeps things as they are; it changes nothing itself. It counts from today, for good, and changes the alternative in use. Take the workouts and their exercise ids from get_workouts, and new exercises' ids from search_exercises.`,
    args: z.object({
      workouts: z
        .array(z.object({ workoutId: z.number().int().positive(), ...edit }))
        .min(1)
        .max(3)
        .refine((edits) => new Set(edits.map((e) => e.workoutId)).size === edits.length, {
          message: 'name each workout once, with all of its changes',
        }),
    }),
    run: async ({ workouts: given }, { supabase, language, today, threadId, workoutUnit }) => {
      const edits = given as (Edit & Settings & { workoutId: number })[];
      const found = read(
        await supabase
          .from('workouts')
          .select(
            'id, name, type, weekdays, workout_exercises (exercise_id, sets, target_reps_min, target_reps_max, target_seconds, target_meters, rest_seconds, superset)',
          )
          .eq('active', true)
          .in(
            'id',
            edits.map((edit) => edit.workoutId),
          ),
      );
      const changed = edits.map((edit) => found.find((w) => w.id === edit.workoutId));
      if (changed.some((workout) => !workout)) {
        return { error: REFUSALS.meanings.BB006 };
      }
      const names = await editNames(supabase, language, edits);
      if (typeof names === 'string') return { error: names };
      const proposed = await supabase.rpc('propose_coach_workouts', {
        thread_id: threadId,
        edits: edits.map((edit) => ({
          workoutId: edit.workoutId,
          ...editOf(edit),
          ...settingsOf(edit, workoutUnit),
        })),
        today,
      });
      if (proposed.error) return refused(proposed.error, REFUSALS);
      const proposal: ProposalCard = {
        kind: 'workouts',
        id: proposed.data,
        workouts: edits.map((edit, index) => {
          const workout = changed[index]!;
          const adjusted = adjustedOf(edit, workout.workout_exercises, names, workoutUnit);
          return {
            workout: { name: workout.name, type: workout.type },
            weekdays: workout.weekdays,
            ...(edit.name !== undefined && edit.name !== workout.name && { rename: edit.name }),
            ...(edit.weekdays && { toWeekdays: edit.weekdays }),
            ...(adjusted.length > 0 && { adjusted }),
            ...changesOf(edit, names),
          };
        }),
      };
      return { proposal };
    },
  });
}

/** What a proposal sets of a workout beyond its exercises, as change_workout() takes it. */
function settingsOf({ name, weekdays, adjust }: Settings, unit: WeightUnit) {
  return {
    ...(name !== undefined && { name }),
    ...(weekdays !== undefined && { weekdays }),
    ...(adjust && {
      adjust: adjust.map(({ why: _, setTargets, ...rest }) => ({
        ...rest,
        ...(setTargets && { setTargets: setTargetsInKg(setTargets, unit) }),
      })),
    }),
  };
}

/** A workout's exercise as read for a card. */
type ReadExercise = Pick<
  Tables<'workout_exercises'>,
  | 'exercise_id'
  | 'sets'
  | 'target_reps_min'
  | 'target_reps_max'
  | 'target_seconds'
  | 'target_meters'
  | 'rest_seconds'
  | 'superset'
>;

/**
 * What changes of the exercises a workout keeps, as they are and will be, for its card: those
 * named, and the others of a superset whose rest one of them gives, as changed_workout() shares it.
 */
function adjustedOf(
  { adjust = [] }: Settings,
  exercises: ReadExercise[],
  names: Map<string, string>,
  unit: WeightUnit,
): AdjustedExercise[] {
  const named = (id: string) => names.get(id) ?? id;
  const adjusted = new Set(adjust.map((a) => a.exerciseId));
  return adjust.flatMap((a) => {
    const own = exercises.find((e) => e.exercise_id === a.exerciseId);
    if (!own) return [];
    const rest = a.restSeconds;
    const partners =
      rest === undefined || own.superset === null
        ? []
        : exercises.filter(
            (e) =>
              e.superset === own.superset &&
              !adjusted.has(e.exercise_id) &&
              e.rest_seconds !== rest,
          );
    return [
      {
        name: named(a.exerciseId),
        // The sets with a new range, which reads with them, or when they change alone.
        ...(((a.sets !== undefined && a.sets !== own.sets) || a.target) && {
          sets: { from: own.sets, to: a.sets ?? own.sets },
        }),
        ...(a.target && { target: { from: targetOf(own), to: a.target } }),
        ...(rest !== undefined &&
          rest !== own.rest_seconds && { restSeconds: { from: own.rest_seconds, to: rest } }),
        ...(a.setTargets && {
          setTargets: setTargetsInKg(a.setTargets, unit).map((t): CardSetTarget => ({
            weightKg: t.weightKg ?? null,
            reps: t.reps ?? null,
            seconds: t.seconds ?? null,
          })),
        }),
      },
      ...partners.map((e) => ({
        name: named(e.exercise_id),
        restSeconds: { from: e.rest_seconds, to: rest! },
      })),
    ];
  });
}

/** What an edit changes, named, as its card shows it. */
function changesOf(
  { swaps = [], remove = [], add = [] }: Edit,
  names: Map<string, string>,
): ExerciseChanges {
  const named = (id: string) => names.get(id) ?? id;
  return {
    swaps: swaps.map((swap) => ({
      from: named(swap.replace),
      to: named(swap.with),
      sets: swap.sets,
      target: swap.target,
      why: swap.why,
    })),
    removed: remove.map((e) => ({ name: named(e.exerciseId), why: e.why })),
    added: add.map((e) => ({
      name: named(e.exerciseId),
      sets: e.sets,
      target: e.target,
      why: e.why,
    })),
  };
}

type AlternativeCard = Extract<ProposalCard, { kind: 'alternative' }>;
type SwitchCard = Extract<ProposalCard, { kind: 'alternative_switch' }>;

/** One of the user's active workouts, by its id, with what its card names it by. */
function workoutForCard(supabase: Client, id: number) {
  return supabase
    .from('workouts')
    .select('id, name, type')
    .eq('active', true)
    .eq('id', id)
    .maybeSingle();
}

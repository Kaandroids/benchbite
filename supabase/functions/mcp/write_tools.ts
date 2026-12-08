// What a connected assistant may change of the user's eating and weight (#848, ADR 0210): meals,
// a food found with search_foods or one it estimated itself, which becomes the user's own food as
// Bite's estimates do; corrections and deletions of meals by their id from get_meal_log; and the
// weight. Each tool goes through the functions and rows the app uses, with the assistant's token,
// so the database's rules and row level security decide; and each change is marked as the
// assistant's (assistant_client_id).
import { z } from 'zod';

import { type ReadContext } from '../_shared/coach/read_tools.ts';
import { defineTool } from '../_shared/coach/tool.ts';
import { DAY } from '../_shared/coach/day.ts';
import { Constants } from '../_shared/database.types.ts';
import { MAX_SERVING_GRAMS, refOfKey } from '../_shared/foods.ts';
import { MAX_ESTIMATE_ITEMS } from '../_shared/meal/estimate.ts';
import { LOGGABLE_DAYS } from '../_shared/meal/limits.ts';
import { logError } from '../_shared/supabase.ts';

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

/** What the database refused, said so that the assistant can correct it. */
function refusal(error: { code?: string; message?: string }, what: string) {
  switch (error.code) {
    case 'BB020':
      return { error: `Only today and the ${LOGGABLE_DAYS} days before can be logged.` };
    case '23514':
      return { error: `The values are out of range: ${what}.` };
    case '42501':
      return { error: 'Benchbite does not let the connector do this.', reason: 'not_allowed' };
    default:
      logError(`Could not ${what}`, error);
      return { error: `Could not ${what} just now. Try again in a moment.`, reason: 'unavailable' };
  }
}

const writeTool = <A extends z.ZodType, Name extends string>(definition: {
  name: Name;
  description: string;
  args: A;
  run: (args: z.infer<A>, context: ReadContext) => Promise<unknown>;
}) => defineTool<A, ReadContext, Name>(definition);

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
        const logged = [];
        for (const item of items) {
          if ('ref' in item) {
            const ref = refOfKey(item.ref);
            if (!ref)
              return { error: `There is no food ${item.ref}; take its ref from search_foods.` };
            logged.push({
              ...(ref.kind === 'library' && { food_id: ref.id }),
              ...(ref.kind === 'custom' && { custom_food_id: ref.id }),
              ...(ref.kind === 'recipe' && { recipe_id: ref.id }),
              grams: item.grams,
            });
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
        if (error) return refusal(error, 'log the meal');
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
      run: async ({ id, grams, meal, day }, { supabase }) => {
        const { data, error } = await supabase
          .from('meal_entries')
          .update({
            ...(grams !== undefined && { grams, portion_unit: null, portion_count: null }),
            ...(meal && { meal }),
            ...(day && { day }),
          })
          .eq('id', id)
          .select('id, day, meal, grams, kcal');
        if (error) return refusal(error, 'change the meal entry');
        const [entry] = data ?? [];
        if (!entry)
          return { error: `There is no meal entry ${id}; take its id from get_meal_log.` };
        return { ...entry, kcal: Math.round(entry.kcal ?? 0) };
      },
    }),
  },
  {
    destructive: true,
    tool: writeTool({
      name: 'delete_meal_entry',
      description:
        'Deletes a meal entry, by the id get_meal_log gave. The user can bring it back in the app.',
      args: z.object({
        id: z.number().int().positive().describe("The entry's id, from get_meal_log."),
      }),
      run: async ({ id }, { supabase }) => {
        const { data, error } = await supabase
          .from('meal_entries')
          .delete()
          .eq('id', id)
          .select('id');
        if (error) return refusal(error, 'delete the meal entry');
        if (!data?.length) {
          return { error: `There is no meal entry ${id}; take its id from get_meal_log.` };
        }
        return { deleted: id };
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
        const kg = Math.round((unit === 'lb' ? weight * 0.45359237 : weight) * 10) / 10;
        const { error } = await supabase.rpc('log_weight', { weight_kg: kg, today });
        if (error) return refusal(error, 'log the weight (30 to 300 kg)');
        return { day: today, weightKg: kg };
      },
    }),
  },
];

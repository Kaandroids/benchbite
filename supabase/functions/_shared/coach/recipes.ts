// One of the user's recipes as it is kept (#875, ADR 0212): its name, servings and ingredients,
// each with its food's name in the user's language and its values, for get_recipe, for a
// connected assistant's change to it and for Bite's card of one. Read with the caller's token, so
// that row level security keeps it to the user's own recipes.
import type { Database } from '../database.types.ts';
import { type FoodId, type FoodRef, refKey, tenth } from '../foods.ts';
import type { Language } from '../prompt.ts';
import type { Client } from '../supabase.ts';
import { inLanguage } from './names.ts';

type PortionUnit = Database['public']['Enums']['portion_unit'];

/** A food's values per 100 g. */
export type Per100g = { kcal: number; proteinG: number; carbsG: number; fatG: number };

/** An ingredient of a recipe: its food, by its ids and ref, named, with its grams and values. */
export type StoredIngredient = {
  food: FoodId;
  ref: string;
  name: string;
  grams: number;
  portion?: { unit: PortionUnit; count: number };
  per100g: Per100g;
};

export type StoredRecipe = {
  id: number;
  name: string;
  servings: number;
  servingUnit: PortionUnit;
  ingredients: StoredIngredient[];
};

/** The user's recipe in use of the id, or null when they have none such. */
export async function storedRecipe(
  supabase: Client,
  language: Language,
  id: number,
): Promise<StoredRecipe | null> {
  const { data, error } = await supabase
    .from('recipes')
    .select(
      `id, name, servings, serving_unit, recipe_ingredients (position, food_id, custom_food_id,
        grams, portion_unit, portion_count, foods (kcal, protein_g, carbs_g, fat_g),
        custom_foods (name, kcal, protein_g, carbs_g, fat_g))`,
    )
    .eq('id', id)
    .is('archived_at', null)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const rows = [...data.recipe_ingredients].sort((a, b) => a.position - b.position);
  const libraryIds = rows.flatMap((row) => (row.food_id ? [row.food_id] : []));
  const names = libraryIds.length ? await foodNames(supabase, language, libraryIds) : new Map();
  return {
    id: data.id,
    name: data.name,
    servings: data.servings,
    servingUnit: data.serving_unit,
    ingredients: rows.map((row) => {
      const ref: FoodRef = row.food_id
        ? { kind: 'library', id: row.food_id }
        : { kind: 'custom', id: row.custom_food_id! };
      const values = row.foods ?? row.custom_foods;
      return {
        food: row.food_id ? { foodId: row.food_id } : { customFoodId: row.custom_food_id! },
        ref: refKey(ref),
        name: (row.food_id ? names.get(row.food_id) : row.custom_foods?.name) ?? refKey(ref),
        grams: row.grams,
        ...(row.portion_unit &&
          row.portion_count !== null && {
            portion: { unit: row.portion_unit, count: row.portion_count },
          }),
        per100g: {
          kcal: values?.kcal ?? 0,
          proteinG: values?.protein_g ?? 0,
          carbsG: values?.carbs_g ?? 0,
          fatG: values?.fat_g ?? 0,
        },
      };
    }),
  };
}

/** What `grams` of a food with these values add, to a tenth. */
export function valuesOf(grams: number, per100g: Per100g): Per100g {
  const of = (value: number) => tenth((grams * value) / 100);
  return {
    kcal: of(per100g.kcal),
    proteinG: of(per100g.proteinG),
    carbsG: of(per100g.carbsG),
    fatG: of(per100g.fatG),
  };
}

/**
 * One serving of a recipe: the whole weight and values shared out, as recipe_values sums them.
 */
export function servingOf(
  servings: number,
  ingredients: { grams: number; per100g: Per100g }[],
): { grams: number } & Per100g {
  const total = (value: (per100g: Per100g) => number) =>
    ingredients.reduce((sum, { grams, per100g }) => sum + (grams * value(per100g)) / 100, 0);
  const perServing = (value: number) => tenth(value / servings);
  return {
    grams: perServing(ingredients.reduce((sum, { grams }) => sum + grams, 0)),
    kcal: perServing(total((v) => v.kcal)),
    proteinG: perServing(total((v) => v.proteinG)),
    carbsG: perServing(total((v) => v.carbsG)),
    fatG: perServing(total((v) => v.fatG)),
  };
}

/** The library foods' names in `language`, else in English. */
async function foodNames(supabase: Client, language: Language, ids: string[]) {
  const { data, error } = await supabase
    .from('food_names')
    .select('food_id, language, name')
    .in('language', [language, 'en'])
    .in('food_id', ids);
  if (error) throw error;
  return inLanguage(
    data.map((row) => ({ id: row.food_id, language: row.language, name: row.name })),
    language,
  );
}

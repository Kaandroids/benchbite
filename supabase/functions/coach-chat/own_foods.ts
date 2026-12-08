// What Bite's proposals of a recipe and of changes to the favourites (ADR 0172) need of the foods:
// how a proposal names a food, the food each name Bite gives is, as search_foods() names it, and
// the cards.
import type {
  CardFavourite,
  CardIngredient,
  PortionUnit,
  ProposalCard,
} from '../_shared/coach/chat.ts';
import { type FoodId, foodIdOfRef, nameKey, refOfRow, tenth } from '../_shared/foods.ts';
import { type Per100g, servingOf, type StoredRecipe, valuesOf } from '../_shared/coach/recipes.ts';
import { type FoundFood, searchOnce } from '../_shared/meal/match.ts';
import type { Language } from '../_shared/prompt.ts';
import type { Client } from '../_shared/supabase.ts';

export function foodIdOf(food: FoundFood): FoodId {
  return foodIdOfRef(refOfRow(food));
}

/**
 * The food each of `names` is, of those search_foods() finds for it, as the user: one whose name
 * is that name, compared as the search compares names, that `takes`; none when there is no such
 * food. Bite gives the names search_foods gave it, so a name that only starts alike is another
 * food.
 */
export async function foodsNamed(
  supabase: Client,
  language: Language,
  names: string[],
  takes: (food: FoundFood) => boolean = () => true,
): Promise<(FoundFood | undefined)[]> {
  const search = searchOnce(supabase, language);
  const found = await Promise.all(names.map((name) => search(name.trim())));
  return names.map((name, index) =>
    found[index]!.find((food) => takes(food) && nameKey(food.name) === nameKey(name)),
  );
}

/** An ingredient of a recipe Bite proposes: its food, its grams, and the portion picked, if one. */
export type RecipeIngredient = {
  food: FoundFood;
  grams: number;
  portion?: { unit: PortionUnit; count: number };
};

/**
 * The card of a recipe: each ingredient with its calories, and one serving, the whole weight and
 * values shared out, as recipe_values sums them.
 */
export function recipeCard(
  id: number,
  recipe: { name: string; servings: number; servingUnit: PortionUnit },
  ingredients: RecipeIngredient[],
): Extract<ProposalCard, { kind: 'recipe' }> {
  const total = (value: (food: FoundFood) => number) =>
    ingredients.reduce((sum, { food, grams }) => sum + (grams * value(food)) / 100, 0);
  const perServing = (value: number) => tenth(value / recipe.servings);
  return {
    kind: 'recipe',
    id,
    name: recipe.name.trim(),
    servings: recipe.servings,
    servingUnit: recipe.servingUnit,
    ingredients: ingredients.map(({ food, grams, portion }): CardIngredient => ({
      name: food.name,
      grams,
      kcal: tenth((grams * food.kcal) / 100),
      ...(portion && { portion }),
    })),
    serving: {
      grams: perServing(ingredients.reduce((sum, { grams }) => sum + grams, 0)),
      kcal: perServing(total((food) => food.kcal)),
      proteinG: perServing(total((food) => food.protein_g)),
      carbsG: perServing(total((food) => food.carbs_g)),
      fatG: perServing(total((food) => food.fat_g)),
    },
  };
}

/** A food a favourites card adds or takes out: per 100 g, or per serving for a recipe. */
export function favouriteOf(food: FoundFood, add: boolean): CardFavourite {
  if (food.recipe_id !== null && food.portion_unit && food.portion_grams) {
    return {
      name: food.name,
      add,
      kcal: Math.round((food.kcal * food.portion_grams) / 100),
      serving: food.portion_unit,
    };
  }
  return { name: food.name, add, kcal: Math.round(food.kcal) };
}

/** An ingredient a change to a recipe gives it: its food by its ids, named, with its values. */
export type CardRecipeIngredient = {
  food: FoodId;
  name: string;
  grams: number;
  portion?: { unit: PortionUnit; count: number };
  per100g: Per100g;
};

/**
 * The card of a change to a recipe (ADR 0212): the recipe as it will be, with what it was of the
 * name, servings and unit it changes; each ingredient with its calories, its grams before when they
 * change and marked when it is added, as the same food before tells; those left out by name; and
 * one serving as it will be.
 */
export function recipeChangeCard(
  id: number,
  before: StoredRecipe,
  change: { name?: string; servings?: number; servingUnit?: PortionUnit },
  ingredients: CardRecipeIngredient[],
): Extract<ProposalCard, { kind: 'recipe_change' }> {
  const key = (food: FoodId) => JSON.stringify(food);
  const had = new Map(before.ingredients.map((i) => [key(i.food), i]));
  const kept = new Set(ingredients.map((i) => key(i.food)));
  const name = change.name?.trim() ?? before.name;
  const servings = change.servings ?? before.servings;
  const servingUnit = change.servingUnit ?? before.servingUnit;
  return {
    kind: 'recipe_change',
    id,
    name,
    servings,
    servingUnit,
    was: {
      ...(name !== before.name && { name: before.name }),
      ...(servings !== before.servings && { servings: before.servings }),
      ...(servingUnit !== before.servingUnit && { servingUnit: before.servingUnit }),
    },
    ingredients: ingredients.map((i) => {
      const old = had.get(key(i.food));
      return {
        name: i.name,
        grams: i.grams,
        kcal: valuesOf(i.grams, i.per100g).kcal,
        ...(i.portion && { portion: i.portion }),
        ...(old ? old.grams !== i.grams && { wasGrams: old.grams } : { added: true as const }),
      };
    }),
    removed: before.ingredients.filter((i) => !kept.has(key(i.food))).map((i) => i.name),
    serving: servingOf(servings, ingredients),
  };
}

// The user's own foods as Bite and the connector compare them (ADR 0172): which food a row of
// search_foods() is, and the favourites that can still be logged.
import { refOfRow } from '../foods.ts';
import type { FoundFood } from '../meal/match.ts';
import type { Language } from '../prompt.ts';
import type { Client } from '../supabase.ts';

/** A food as a proposal names it, as the database does: by exactly one of its ids. */
export type FoodId =
  | { foodId: string }
  | { customFoodId: number }
  | {
      recipeId: number;
    };

export function foodIdOf(food: FoundFood): FoodId {
  const ref = refOfRow(food);
  switch (ref.kind) {
    case 'recipe':
      return { recipeId: ref.id };
    case 'custom':
      return { customFoodId: ref.id };
    case 'library':
      return { foodId: ref.id };
  }
}

/** Whether two rows are the same food. */
export function isSameFood(a: FoundFood, b: FoundFood): boolean {
  const [x, y] = [refOfRow(a), refOfRow(b)];
  return x.kind === y.kind && x.id === y.id;
}

/** The user's favourites that can still be logged, newest first. */
export async function favouriteFoods(supabase: Client, language: Language): Promise<FoundFood[]> {
  const { data, error } = await supabase.rpc('list_favourite_foods', {
    language,
  });
  if (error) throw error;
  return data as FoundFood[];
}

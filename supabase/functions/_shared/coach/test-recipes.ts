// A recipe as the database gives it, and a client reading it, for the tests of the tools that read
// and change recipes.

/** "Oat bowl", two bowls: oats by two of their portions, then an own food, kept out of order. */
export const OAT_BOWL = {
  id: 12,
  name: 'Oat bowl',
  servings: 2,
  serving_unit: 'bowl',
  recipe_ingredients: [
    {
      position: 1,
      food_id: null,
      custom_food_id: 9,
      grams: 150,
      portion_unit: null,
      portion_count: null,
      foods: null,
      custom_foods: { name: 'Apple mash', kcal: 60, protein_g: 0.4, carbs_g: 14, fat_g: 0.2 },
    },
    {
      position: 0,
      food_id: 'C133000',
      custom_food_id: null,
      grams: 100,
      portion_unit: 'bowl',
      portion_count: 2,
      foods: { kcal: 348, protein_g: 13.2, carbs_g: 53, fat_g: 6.5 },
      custom_foods: null,
    },
  ],
};

/**
 * A client that has `recipe` (none for null), names the library's oats "Oat flakes", and answers
 * every call of a function with `answer`, keeping each in `asked`.
 */
export function recipeClient(
  recipe: unknown = OAT_BOWL,
  answer: { data: unknown; error: unknown } = { data: 41, error: null },
) {
  const asked: unknown[] = [];
  const supabase = {
    from: (table: string) => {
      if (table === 'recipes') {
        const chain = {
          select: () => chain,
          eq: (column: string, value: unknown) => (asked.push(['recipe', column, value]), chain),
          is: () => chain,
          maybeSingle: () => Promise.resolve({ data: recipe, error: null }),
        };
        return chain;
      }
      const names = {
        select: () => names,
        in: (column: string) =>
          column === 'food_id'
            ? Promise.resolve({
                data: [{ food_id: 'C133000', language: 'en', name: 'Oat flakes' }],
                error: null,
              })
            : names,
      };
      return names;
    },
    rpc: (name: string, args: unknown) => {
      asked.push(['rpc', name, args]);
      return Promise.resolve(answer);
    },
  };
  return { supabase, asked };
}

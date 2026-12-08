import { assertEquals } from '@std/assert';

import { READ_TOOLS, type ReadContext } from './read_tools.ts';
import { storedRecipe } from './recipes.ts';
import { recipeClient } from './test-recipes.ts';

/** A read tool by its name. */
const tool = (name: string) => READ_TOOLS.find((each) => each.name === name)!;

const context = (supabase: unknown) =>
  ({ supabase, language: 'en', workoutUnit: 'kg', today: '2026-12-08' }) as unknown as ReadContext;

Deno.test(
  'reads a recipe with its ingredients in order, each named and with its values',
  async () => {
    const { supabase } = recipeClient();
    const recipe = await storedRecipe(supabase as unknown as ReadContext['supabase'], 'en', 12);
    assertEquals(recipe?.ingredients, [
      {
        food: { foodId: 'C133000' },
        ref: 'food:C133000',
        name: 'Oat flakes',
        grams: 100,
        portion: { unit: 'bowl', count: 2 },
        per100g: { kcal: 348, proteinG: 13.2, carbsG: 53, fatG: 6.5 },
      },
      {
        food: { customFoodId: 9 },
        ref: 'own:9',
        name: 'Apple mash',
        grams: 150,
        per100g: { kcal: 60, proteinG: 0.4, carbsG: 14, fatG: 0.2 },
      },
    ]);
  },
);

Deno.test('gives a recipe by its ref, with a serving shared out', async () => {
  const { supabase, asked } = recipeClient();
  assertEquals(await tool('get_recipe').call({ ref: 'recipe:12' }, context(supabase)), {
    ref: 'recipe:12',
    name: 'Oat bowl',
    servings: 2,
    servingUnit: 'bowl',
    ingredients: [
      { ref: 'food:C133000', name: 'Oat flakes', grams: 100, kcal: 348 },
      { ref: 'own:9', name: 'Apple mash', grams: 150, kcal: 90 },
    ],
    serving: { grams: 125, kcal: 219, proteinG: 6.9, carbsG: 37, fatG: 3.4 },
  });
  assertEquals(asked, [['recipe', 'id', 12]]);
});

Deno.test('says so of a ref that is no recipe of the user', async () => {
  const none = recipeClient(null);
  const error = { error: "There is no such recipe of the user's; take its ref from search_foods." };
  assertEquals(await tool('get_recipe').call({ ref: 'recipe:13' }, context(none.supabase)), error);
  assertEquals(await tool('get_recipe').call({ ref: 'own:9' }, context(none.supabase)), error);
  assertEquals(none.asked, [['recipe', 'id', 13]]);
});

/** A client with the weights, the profile's unit and the targets' basis given. */
function bodyClient(unit: 'kg' | 'lb', basis: Record<string, unknown> | null) {
  const asked: unknown[] = [];
  const weights = {
    select: () => weights,
    gte: (_: string, day: string) => (asked.push(['from', day]), weights),
    lte: (_: string, day: string) => (asked.push(['to', day]), weights),
    order: () =>
      Promise.resolve({
        data: [
          { measured_on: '2026-12-01', weight_kg: 80 },
          { measured_on: '2026-12-08', weight_kg: 79.4 },
        ],
        error: null,
      }),
  };
  const profile = {
    select: () => profile,
    maybeSingle: () => Promise.resolve({ data: { weight_unit: unit }, error: null }),
  };
  return {
    supabase: {
      from: (table: string) => (table === 'weight_entries' ? weights : profile),
      rpc: (name: string) => ({
        maybeSingle: () => (
          asked.push(['rpc', name]),
          Promise.resolve({ data: basis, error: null })
        ),
      }),
    },
    asked,
  };
}

const BASIS = {
  calories: 1800,
  protein_g: 130,
  carbs_g: 180,
  fat_g: 60,
  own: false,
  calorie_floor: 1500,
  goal: 'lose_fat',
  weekly_pace_kg: 0.5,
  achievable_weekly_pace_kg: 0.4,
  target_weight_kg: 72,
  activity_level: 'light',
};

Deno.test('gives the weights of a range and the goal, in the unit the user weighs in', async () => {
  const { supabase, asked } = bodyClient('lb', BASIS);
  assertEquals(
    await tool('get_weight').call({ from: '2026-12-01', to: '2026-12-08' }, context(supabase)),
    {
      weights: [
        { day: '2026-12-01', weightLb: 176.4 },
        { day: '2026-12-08', weightLb: 175 },
      ],
      goal: { kind: 'lose_fat', targetWeightLb: 158.7, weeklyPaceLb: 1.1 },
    },
  );
  assertEquals(asked, [
    ['from', '2026-12-01'],
    ['to', '2026-12-08'],
    ['rpc', 'nutrition_targets_basis'],
  ]);
  const tooLong = await tool('get_weight').call(
    { from: '2026-10-01', to: '2026-12-08' },
    context(supabase),
  );
  assertEquals(typeof (tooLong as { error: string }).error, 'string');
});

Deno.test('gives the targets, whose they are and what they rest on, without the age', async () => {
  const { supabase } = bodyClient('kg', BASIS);
  assertEquals(await tool('get_targets').call({}, context(supabase)), {
    calories: 1800,
    proteinG: 130,
    carbsG: 180,
    fatG: 60,
    own: false,
    calorieFloor: 1500,
    basis: { goal: 'lose_fat', weeklyPaceKg: 0.5, heldToWeeklyPaceKg: 0.4, activity: 'light' },
  });
  const none = bodyClient('kg', null);
  assertEquals(await tool('get_targets').call({}, context(none.supabase)), { targets: null });
});

import { assertEquals, assertRejects } from '@std/assert';

import type { ReadContext } from '../_shared/coach/read_tools.ts';
import { WRITE_TOOLS } from './write_tools.ts';

/** A write tool by its name. */
const tool = (name: string) => WRITE_TOOLS.find((each) => each.tool.name === name)!.tool;

type Answer = { data: unknown; error: { code?: string; message?: string } | null };

/** A database answering each call as given, and what each call asked, kept in `asked`. */
function database(answer: Answer) {
  const asked: unknown[] = [];
  const query = (table: string) => {
    const chain = {
      update: (values: unknown) => (asked.push(['update', table, values]), chain),
      delete: () => (asked.push(['delete', table]), chain),
      eq: (column: string, value: unknown) => (asked.push(['eq', column, value]), chain),
      gte: (column: string, value: unknown) => (asked.push(['gte', column, value]), chain),
      select: () => Promise.resolve(answer),
    };
    return chain;
  };
  const supabase = {
    rpc: (name: string, args: unknown) => {
      asked.push(['rpc', name, args]);
      return Promise.resolve(answer);
    },
    from: query,
  };
  const context = { supabase, language: 'en', workoutUnit: 'kg', today: '2026-12-08' };
  return { context: context as unknown as ReadContext, asked };
}

Deno.test(
  'logs foods by their ref and estimated ones by their values, today by default',
  async () => {
    const { context, asked } = database({
      data: [
        { entry_id: 1, custom_food_id: null, created_food: false, kcal: 58.4 },
        { entry_id: 2, custom_food_id: 9, created_food: true, kcal: 420 },
      ],
      error: null,
    });
    const logged = await tool('log_meal').call(
      {
        meal: 'dinner',
        items: [
          { ref: 'food:C660000', grams: 200 },
          {
            name: 'Lentil stew',
            grams: 350,
            per100g: { kcal: 120, proteinG: 8, carbsG: 14, fatG: 4 },
          },
        ],
      },
      context,
    );
    assertEquals(asked, [
      [
        'rpc',
        'log_meal_estimate',
        {
          day: '2026-12-08',
          meal: 'dinner',
          items: [
            { food_id: 'C660000', grams: 200 },
            { name: 'Lentil stew', grams: 350, kcal: 120, protein_g: 8, carbs_g: 14, fat_g: 4 },
          ],
        },
      ],
    ]);
    assertEquals(logged, [
      { id: 1, kcal: 58 },
      { id: 2, kcal: 420, newOwnFood: true },
    ]);
  },
);

Deno.test('refuses a ref search_foods cannot have given, and logs nothing', async () => {
  const { context, asked } = database({ data: [], error: null });
  const answer = await tool('log_meal').call(
    { meal: 'lunch', items: [{ ref: 'own:abc', grams: 100 }] },
    context,
  );
  assertEquals(answer, { error: 'There is no food own:abc; take its ref from search_foods.' });
  assertEquals(asked, []);
});

Deno.test('says a day that cannot be logged, as the database refuses it', async () => {
  const { context } = database({ data: null, error: { code: 'BB020', message: 'Only today' } });
  const answer = await tool('log_meal').call(
    { meal: 'lunch', day: '2026-11-01', items: [{ ref: 'recipe:3', grams: 300 }] },
    context,
  );
  assertEquals(answer, { error: 'Only today and the 7 days before can be logged or changed.' });
});

Deno.test('corrects an entry by its id, and says when there is none', async () => {
  const found = database({
    data: [{ id: 4, day: '2026-12-08', meal: 'lunch', grams: 250, kcal: 72.5 }],
    error: null,
  });
  assertEquals(await tool('update_meal_entry').call({ id: 4, grams: 250 }, found.context), {
    id: 4,
    day: '2026-12-08',
    meal: 'lunch',
    grams: 250,
    kcal: 73,
  });
  assertEquals(found.asked, [
    ['update', 'meal_entries', { grams: 250, portion_unit: null, portion_count: null }],
    ['eq', 'id', 4],
    ['gte', 'day', '2026-12-01'],
  ]);

  const none = database({ data: [], error: null });
  assertEquals(await tool('update_meal_entry').call({ id: 5, meal: 'snack' }, none.context), {
    error: 'There is no meal entry 5 of today or the 7 days before; take its id from get_meal_log.',
  });
  // Nothing to change is refused before the database is asked.
  const nothing = database({ data: [], error: null });
  const refused = (await tool('update_meal_entry').call({ id: 5 }, nothing.context)) as object;
  assertEquals('error' in refused, true);
  assertEquals(nothing.asked, []);
});

Deno.test('deletes an entry by its id', async () => {
  const { context, asked } = database({ data: [{ id: 4 }], error: null });
  assertEquals(await tool('delete_meal_entry').call({ id: 4 }, context), { deleted: 4 });
  assertEquals(asked, [
    ['delete', 'meal_entries'],
    ['eq', 'id', 4],
    ['gte', 'day', '2026-12-01'],
  ]);
});

Deno.test("logs today's weight in kg, from pounds too", async () => {
  const { context, asked } = database({ data: null, error: null });
  assertEquals(await tool('log_weight').call({ weight: 180, unit: 'lb' }, context), {
    day: '2026-12-08',
    weightKg: 81.6,
  });
  assertEquals(asked, [['rpc', 'log_weight', { weight_kg: 81.6, today: '2026-12-08' }]]);
});

Deno.test('says what the database refused of a meal, so that it is not tried again', async () => {
  const cases: [string, string][] = [
    ['23503', 'There is no such food; take its ref from search_foods.'],
    ['BB021', 'That day has as many meal entries as it may have.'],
    ['BB022', 'That food was deleted or is no longer in the library; search for it again.'],
    [
      'BB026',
      'The user has as many foods of their own as they may have, so an item the library does not have cannot be saved; tell them.',
    ],
  ];
  for (const [code, said] of cases) {
    const { context } = database({ data: null, error: { code, message: 'refused' } });
    assertEquals(
      await tool('log_meal').call(
        { meal: 'lunch', items: [{ ref: 'own:9', grams: 100 }] },
        context,
      ),
      { error: said },
    );
  }
});

Deno.test('says a failure it cannot name is one to try again', async () => {
  const { context } = database({ data: null, error: { code: '08006', message: 'down' } });
  assertEquals(await tool('delete_meal_entry').call({ id: 4 }, context), {
    error: 'The meal could not be changed just now. Try again in a moment.',
    reason: 'unavailable',
  });
});

Deno.test(
  'leaves a right the role lacks to the server, which answers it for every tool',
  async () => {
    const { context } = database({ data: null, error: { code: '42501', message: 'denied' } });
    await assertRejects(() => tool('log_weight').call({ weight: 80, unit: 'kg' }, context));
  },
);

Deno.test('says a weight out of range', async () => {
  const { context } = database({ data: null, error: { code: '23514', message: 'check' } });
  assertEquals(await tool('log_weight').call({ weight: 900, unit: 'kg' }, context), {
    error: 'A weight is 30 to 300 kg.',
  });
});

Deno.test('says a weight too large for the database at all, not to try again', async () => {
  const { context } = database({ data: null, error: { code: '22003', message: 'overflow' } });
  assertEquals(await tool('log_weight').call({ weight: 1200, unit: 'kg' }, context), {
    error: 'A weight is 30 to 300 kg.',
  });
});

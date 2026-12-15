import { assertEquals, assertRejects } from '@std/assert';

import type { ReadContext } from '../_shared/coach/read_tools.ts';
import { recipeClient } from '../_shared/coach/test-recipes.ts';
import { WRITE_TOOLS } from './write_tools.ts';

/** A write tool by its name. */
const tool = (name: string) => WRITE_TOOLS.find((each) => each.tool.name === name)!.tool;

type Answer = { data: unknown; error: { code?: string; message?: string } | null };

/**
 * A database answering each call as given, a single row read as `single` if given, and what each
 * call asked, kept in `asked`.
 */
function database(answer: Answer, single: Answer = answer) {
  const asked: unknown[] = [];
  const query = (table: string) => {
    const chain = {
      is: (column: string, value: unknown) => (asked.push(['is', column, value]), chain),
      maybeSingle: () => (asked.push(['maybeSingle', table]), Promise.resolve(single)),
      update: (values: unknown) => (asked.push(['update', table, values]), chain),
      delete: () => (asked.push(['delete', table]), chain),
      eq: (column: string, value: unknown) => (asked.push(['eq', column, value]), chain),
      gte: (column: string, value: unknown) => (asked.push(['gte', column, value]), chain),
      // Awaited at once, or read on, as save_recipe reads the recipe it saved.
      select: () => Object.assign(Promise.resolve(answer), chain),
    };
    // The library's exercises with what they record, which tell a distance's rest.
    if (table === 'exercises') {
      return {
        select: () => ({
          in: () =>
            Promise.resolve({
              data: [
                { id: 'Pullups', metrics: ['reps'] },
                { id: 'Plank', metrics: ['duration'] },
                { id: 'Rowing_Stationary', metrics: ['distance', 'duration'] },
              ],
              error: null,
            }),
        }),
      };
    }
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

Deno.test('creates a workout, with the rest the app gives where none is given', async () => {
  const { context, asked } = database({ data: 31, error: null });
  const created = await tool('create_workout').call(
    {
      name: 'Upper',
      weekdays: [2, 5],
      exercises: [
        { exerciseId: 'Pullups', sets: 3, target: { reps: { min: 5, max: 10 } } },
        { exerciseId: 'Plank', sets: 3, target: { seconds: 45 }, restSeconds: 60 },
        { exerciseId: 'Rowing_Stationary', sets: 1, target: { meters: 2000 } },
      ],
    },
    context,
  );
  assertEquals(created, { id: 31 });
  assertEquals(asked, [
    [
      'rpc',
      'save_workout',
      {
        workout: {
          name: 'Upper',
          weekdays: [2, 5],
          exercises: [
            {
              exerciseId: 'Pullups',
              sets: 3,
              target: { reps: { min: 5, max: 10 } },
              restSeconds: 90,
            },
            { exerciseId: 'Plank', sets: 3, target: { seconds: 45 }, restSeconds: 60 },
            { exerciseId: 'Rowing_Stationary', sets: 1, target: { meters: 2000 }, restSeconds: 0 },
          ],
        },
        today: '2026-12-08',
      },
    ],
  ]);
});

Deno.test(
  'changes a workout in place with only what is named, and refuses nothing named',
  async () => {
    const { context, asked } = database({ data: 31, error: null });
    assertEquals(
      await tool('change_workout').call(
        {
          id: 31,
          weekdays: [1, 4],
          adjust: [{ exerciseId: 'Plank', sets: 4 }],
          remove: ['Pullups'],
        },
        context,
      ),
      { changed: 31 },
    );
    assertEquals(asked, [
      [
        'rpc',
        'change_workout',
        {
          workout_id: 31,
          change: {
            weekdays: [1, 4],
            adjust: [{ exerciseId: 'Plank', sets: 4 }],
            remove: ['Pullups'],
          },
          today: '2026-12-08',
        },
      ],
    ]);
    const nothing = database({ data: null, error: null });
    const refused = (await tool('change_workout').call({ id: 31 }, nothing.context)) as object;
    assertEquals('error' in refused, true);
    assertEquals(nothing.asked, []);
  },
);

Deno.test('archives a workout, and says the archive comes with premium', async () => {
  const done = database({ data: null, error: null });
  assertEquals(await tool('archive_workout').call({ id: 31 }, done.context), { archived: 31 });
  assertEquals(done.asked, [
    ['rpc', 'set_workout_active', { workout_id: 31, active: false, today: '2026-12-08' }],
  ]);
  const free = database({ data: null, error: { code: 'BB054', message: 'premium' } });
  assertEquals(await tool('archive_workout').call({ id: 31 }, free.context), {
    error: 'Archiving workouts comes with premium.',
  });
});

Deno.test("sets the user's targets from today, and says the plan's limit", async () => {
  const set = database({ data: null, error: null });
  const targets = { calories: 2200, proteinG: 150, carbsG: 220, fatG: 70 };
  assertEquals(await tool('set_targets').call(targets, set.context), {
    ...targets,
    fromDay: '2026-12-08',
  });
  assertEquals(set.asked, [
    ['rpc', 'save_own_targets_within_floor', { targets, today: '2026-12-08' }],
  ]);
  const full = database({ data: null, error: { code: 'BB009', message: 'limit' } });
  assertEquals(
    await tool('create_workout').call(
      {
        name: 'One more',
        weekdays: [],
        exercises: [{ exerciseId: 'Plank', sets: 1, target: { seconds: 30 } }],
      },
      full.context,
    ),
    {
      error:
        'The user has as many workouts as they may have; they can archive one in the app first.',
    },
  );
});

Deno.test('refuses a target the database cannot keep, before asking it', async () => {
  const { context, asked } = database({ data: null, error: null });
  for (const target of [{ seconds: 40000 }, { reps: { min: 12, max: 8 } }]) {
    const refused = (await tool('change_workout').call(
      { id: 31, add: [{ exerciseId: 'Plank', sets: 3, target }] },
      context,
    )) as object;
    assertEquals('error' in refused, true);
  }
  assertEquals(asked, []);
});

Deno.test("gives the sets' own target weights in kg, and asks for their unit", async () => {
  const { context, asked } = database({ data: 31, error: null });
  await tool('change_workout').call(
    {
      id: 31,
      unit: 'lb',
      adjust: [{ exerciseId: 'Bench', restSeconds: 150, setTargets: [{ weight: 135, reps: 8 }] }],
    },
    context,
  );
  assertEquals(asked, [
    [
      'rpc',
      'change_workout',
      {
        workout_id: 31,
        change: {
          adjust: [
            { exerciseId: 'Bench', restSeconds: 150, setTargets: [{ weightKg: 61.23, reps: 8 }] },
          ],
        },
        today: '2026-12-08',
      },
    ],
  ]);
  const unitless = database({ data: null, error: null });
  const refused = (await tool('change_workout').call(
    { id: 31, adjust: [{ exerciseId: 'Bench', setTargets: [{ weight: 60, reps: 8 }] }] },
    unitless.context,
  )) as object;
  assertEquals('error' in refused, true);
  assertEquals(unitless.asked, []);
});

Deno.test('says a superset shares one rest', async () => {
  const { context } = database({ data: null, error: { code: 'BB057', message: 'superset' } });
  assertEquals(
    await tool('change_workout').call(
      { id: 31, adjust: [{ exerciseId: 'Plank', restSeconds: 30 }] },
      context,
    ),
    {
      error:
        'The exercises of a superset share one rest: give them the same one, or leave it as it is.',
    },
  );
});

Deno.test("adds an alternative from the one in use, as Bite's are made", async () => {
  const { context, asked } = database({ data: null, error: null });
  assertEquals(
    await tool('add_alternative').call(
      { workoutId: 3, name: 'Home', currentName: 'Gym', remove: ['Plank'] },
      context,
    ),
    { added: 'Home', workoutId: 3 },
  );
  assertEquals(asked, [
    [
      'rpc',
      'apply_assistant_change',
      {
        kind: 'alternative',
        change: {
          workoutId: 3,
          name: 'Home',
          currentName: 'Gym',
          edit: { swaps: [], remove: ['Plank'], add: [] },
        },
        today: '2026-12-08',
      },
    ],
  ]);
  const taken = database({ data: null, error: { code: 'BB049', message: 'name' } });
  assertEquals(
    await tool('add_alternative').call(
      { workoutId: 3, name: 'Gym', remove: ['Plank'] },
      taken.context,
    ),
    {
      error:
        'The workout has an alternative of that name already; switch to it with switch_alternative, or pick another name.',
    },
  );
});

Deno.test('saves a recipe of found foods, and refuses one made of a recipe', async () => {
  const { context, asked } = database(
    { data: null, error: null },
    { data: { id: 7 }, error: null },
  );
  assertEquals(
    await tool('save_recipe').call(
      {
        name: 'Porridge',
        servings: 2,
        servingUnit: 'bowl',
        ingredients: [
          { ref: 'food:C133000', grams: 100 },
          { ref: 'own:9', grams: 300 },
        ],
      },
      context,
    ),
    { saved: 'Porridge', ref: 'recipe:7' },
  );
  assertEquals(asked, [
    [
      'rpc',
      'apply_assistant_change',
      {
        kind: 'recipe',
        change: {
          name: 'Porridge',
          servings: 2,
          servingUnit: 'bowl',
          ingredients: [
            { foodId: 'C133000', grams: 100 },
            { customFoodId: 9, grams: 300 },
          ],
        },
        today: '2026-12-08',
      },
    ],
    ['eq', 'name', 'Porridge'],
    ['is', 'archived_at', null],
    ['maybeSingle', 'recipes'],
  ]);
  // Saved, though it could not be read back: the answer leaves its ref out.
  const unread = database({ data: null, error: null }, { data: null, error: { message: 'down' } });
  assertEquals(
    await tool('save_recipe').call(
      {
        name: 'Porridge',
        servings: 2,
        servingUnit: 'bowl',
        ingredients: [{ ref: 'food:C133000', grams: 100 }],
      },
      unread.context,
    ),
    { saved: 'Porridge' },
  );
  const nested = database({ data: null, error: null });
  assertEquals(
    await tool('save_recipe').call(
      {
        name: 'Bowl',
        servings: 1,
        servingUnit: 'bowl',
        ingredients: [{ ref: 'recipe:4', grams: 100 }],
      },
      nested.context,
    ),
    { error: 'A recipe cannot be an ingredient; give the foods it is made of.' },
  );
  assertEquals(nested.asked, []);
});

Deno.test(
  'changes the favourites by refs, and refuses a ref search_foods never gives',
  async () => {
    const { context, asked } = database({ data: null, error: null });
    await tool('change_favourites').call({ add: ['recipe:4'], remove: ['food:B101000'] }, context);
    assertEquals(asked, [
      [
        'rpc',
        'apply_assistant_change',
        {
          kind: 'favourites',
          change: { add: [{ recipeId: 4 }], remove: [{ foodId: 'B101000' }] },
          today: '2026-12-08',
        },
      ],
    ]);
    const bad = database({ data: null, error: null });
    assertEquals(await tool('change_favourites').call({ add: ['milk'] }, bad.context), {
      error: 'There is no food milk; take its ref from search_foods.',
    });
    assertEquals(bad.asked, []);
  },
);

Deno.test('changes what a recipe change names, and keeps the rest as it is', async () => {
  const { supabase, asked } = recipeClient();
  const context = { supabase, language: 'en', today: '2026-12-08' } as unknown as ReadContext;
  assertEquals(await tool('change_recipe').call({ ref: 'recipe:12', servings: 3 }, context), {
    changed: 'recipe:12',
  });
  assertEquals(asked.at(-1), [
    'rpc',
    'apply_assistant_change',
    {
      kind: 'recipe_change',
      change: {
        id: 12,
        name: 'Oat bowl',
        servings: 3,
        servingUnit: 'bowl',
        ingredients: [
          { foodId: 'C133000', grams: 100, portionUnit: 'bowl', portionCount: 2 },
          { customFoodId: 9, grams: 150 },
        ],
      },
      today: '2026-12-08',
    },
  ]);
  await tool('change_recipe').call(
    { ref: 'recipe:12', name: 'Big bowl', ingredients: [{ ref: 'food:C133000', grams: 120 }] },
    context,
  );
  assertEquals((asked.at(-1) as [string, string, { change: unknown }])[2].change, {
    id: 12,
    name: 'Big bowl',
    servings: 2,
    servingUnit: 'bowl',
    ingredients: [{ foodId: 'C133000', grams: 120 }],
  });
});

Deno.test("changes no recipe that is not the user's, nor puts a recipe in one", async () => {
  const noRecipe = {
    error: "There is no such recipe of the user's; take its ref from search_foods.",
  };
  const none = recipeClient(null);
  const noneContext = { supabase: none.supabase, language: 'en' } as unknown as ReadContext;
  assertEquals(
    await tool('change_recipe').call({ ref: 'recipe:13', servings: 1 }, noneContext),
    noRecipe,
  );
  assertEquals(
    await tool('change_recipe').call({ ref: 'own:9', servings: 1 }, noneContext),
    noRecipe,
  );
  const nested = recipeClient();
  const context = { supabase: nested.supabase, language: 'en' } as unknown as ReadContext;
  assertEquals(
    await tool('change_recipe').call(
      { ref: 'recipe:12', ingredients: [{ ref: 'recipe:4', grams: 100 }] },
      context,
    ),
    { error: 'A recipe cannot be an ingredient; give the foods it is made of.' },
  );
  // Gone since it was read: the database's P0002 is the recipe's.
  const gone = recipeClient(undefined, { data: null, error: { code: 'P0002' } });
  const goneContext = { supabase: gone.supabase, language: 'en' } as unknown as ReadContext;
  assertEquals(
    await tool('change_recipe').call({ ref: 'recipe:12', servings: 1 }, goneContext),
    noRecipe,
  );
  const nothing = await tool('change_recipe').call({ ref: 'recipe:12' }, context);
  assertEquals(typeof (nothing as { error: string }).error, 'string');
});

/** A database that keeps the measurements upserted and gives `bodyFat` as today's body fat. */
function measurementsDatabase(upserted: { error: unknown }, bodyFat: unknown) {
  const asked: unknown[] = [];
  const supabase = {
    from: (table: string) => ({
      upsert: (rows: unknown, options: unknown) => {
        asked.push(['upsert', table, rows, options]);
        return Promise.resolve(upserted);
      },
    }),
    rpc: (name: string, args: unknown) => {
      asked.push(['rpc', name, args]);
      return { maybeSingle: () => Promise.resolve({ data: bodyFat, error: null }) };
    },
  };
  const context = { supabase, language: 'en', workoutUnit: 'kg', today: '2026-12-08' };
  return { context: context as unknown as ReadContext, asked };
}

Deno.test(
  "logs today's body measurements in cm, from inches too, with the body fat after",
  async () => {
    const { context, asked } = measurementsDatabase(
      { error: null },
      { day: '2026-12-08', value: 14.1, estimated: true },
    );
    assertEquals(
      await tool('log_body_measurements').call(
        { unit: 'in', waist: 32.5, upperArm: 14.5 },
        context,
      ),
      {
        day: '2026-12-08',
        logged: { waistIn: 32.5, upperArmIn: 14.5 },
        bodyFat: { percent: 14.1, estimated: true },
      },
    );
    assertEquals(asked, [
      [
        'upsert',
        'body_measurements',
        [
          { kind: 'waist', measured_on: '2026-12-08', value: 82.6 },
          { kind: 'upper_arm', measured_on: '2026-12-08', value: 36.8 },
        ],
        { onConflict: 'user_id,kind,measured_on' },
      ],
      ['rpc', 'body_fat_days', { from_day: '2026-12-08', to_day: '2026-12-08' }],
    ]);
  },
);

Deno.test('logs body fat as measured', async () => {
  const { context, asked } = measurementsDatabase(
    { error: null },
    { day: '2026-12-08', value: 17, estimated: false },
  );
  assertEquals(
    await tool('log_body_measurements').call({ unit: 'cm', bodyFatPercent: 17.04 }, context),
    {
      day: '2026-12-08',
      logged: { bodyFatPercent: 17 },
      bodyFat: { percent: 17, estimated: false },
    },
  );
  assertEquals((asked[0] as unknown[])[2], [
    { kind: 'body_fat', measured_on: '2026-12-08', value: 17 },
  ]);
});

Deno.test('asks for at least one measurement, and says one out of range', async () => {
  const { context, asked } = measurementsDatabase({ error: null }, null);
  const none = await tool('log_body_measurements').call({ unit: 'cm' }, context);
  assertEquals(typeof (none as { error: string }).error, 'string');
  assertEquals(asked, []);

  const refused = measurementsDatabase({ error: { code: '23514', message: 'check' } }, null);
  assertEquals(
    await tool('log_body_measurements').call({ unit: 'cm', waist: 400 }, refused.context),
    { error: 'A length is 10 to 250 cm (4 to 98 in), and body fat 2 to 75 %.' },
  );
});

Deno.test(
  'logs measurements without body fat when none is worked out, or it cannot be read',
  async () => {
    const none = measurementsDatabase({ error: null }, null);
    assertEquals(
      await tool('log_body_measurements').call({ unit: 'cm', chest: 101 }, none.context),
      { day: '2026-12-08', logged: { chestCm: 101 }, bodyFat: null },
    );

    const asked: unknown[] = [];
    const supabase = {
      from: () => ({ upsert: () => Promise.resolve({ error: null }) }),
      rpc: (name: string) => {
        asked.push(name);
        return {
          maybeSingle: () =>
            Promise.resolve({ data: null, error: { code: '08006', message: 'down' } }),
        };
      },
    };
    const context = { supabase, language: 'en', workoutUnit: 'kg', today: '2026-12-08' };
    assertEquals(
      await tool('log_body_measurements').call(
        { unit: 'cm', calf: 38 },
        context as unknown as ReadContext,
      ),
      { day: '2026-12-08', logged: { calfCm: 38 }, bodyFat: null },
    );
    assertEquals(asked, ['body_fat_days']);
  },
);

Deno.test('says a day ahead of the user is refused for measurements too', async () => {
  const { context } = measurementsDatabase({ error: { code: 'BB071', message: 'ahead' } }, null);
  assertEquals(await tool('log_body_measurements').call({ unit: 'cm', waist: 82 }, context), {
    error: "Give the user's own date as today.",
  });
});

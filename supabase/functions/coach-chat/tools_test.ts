import { assertEquals } from '@std/assert';

import { type CardFeature, SHOWN_PROPOSAL_KINDS } from '../_shared/coach/chat.ts';
import { recipeClient } from '../_shared/coach/test-recipes.ts';
import { FOOD_QUERY_LENGTH } from '../_shared/foods.ts';
import { MAX_ESTIMATE_ITEMS } from '../_shared/meal/estimate.ts';
import { type Food, food } from '../_shared/meal/test-foods.ts';
import type { ToolContext } from './tools.ts';
import { addDays } from '../_shared/coach/day.ts';
import { READ_ROW_LIMIT } from '../_shared/coach/read_tools.ts';
import { MAX_FOOD_LOG_CHANGES, PROPOSAL_KINDS, runTool, toolDefinitions } from './tools.ts';

const context = {
  supabase: { rpc: () => Promise.resolve({ data: [], error: null }) },
  language: 'en',
  today: '2026-10-30',
  threadId: 7,
  hasText: true,
  workoutUnit: 'kg',
} as unknown as ToolContext;

Deno.test('tells the model of each tool with its arguments', () => {
  assertEquals(
    toolDefinitions().map((tool) => tool.name),
    [
      'get_workout_history',
      'get_workout_heart_rate',
      'get_meal_log',
      'get_week_summary',
      'get_records',
      'search_foods',
      'search_exercises',
      'get_workouts',
      'get_weight',
      'get_body_measurements',
      'get_targets',
      'get_recipe',
      'propose_workout_change',
      'propose_alternative',
      'propose_alternative_switch',
      'propose_targets_change',
      'propose_food_log_change',
      'log_meal_card',
      'propose_recipe',
      'propose_favourites',
      'save_note',
      'update_note',
      'archive_note',
    ],
  );
});

Deno.test("tells the model each tool's arguments as JSON Schema, from their checks", () => {
  const history = toolDefinitions().find((tool) => tool.name === 'get_workout_history')!;
  assertEquals(history.parameters.type, 'object');
  assertEquals(history.parameters.required, ['from', 'to']);
  assertEquals('$schema' in history.parameters, false);
  const search = toolDefinitions().find((tool) => tool.name === 'search_foods')!;
  const query = (search.parameters.properties as Record<string, { maxLength?: number }>).query;
  // As long as search_foods() searches.
  assertEquals(query.maxLength, FOOD_QUERY_LENGTH.max);
});

Deno.test('answers a wrong call with what is wrong, for the model to correct', async () => {
  assertEquals(await runTool('get_plan', {}, context), { error: 'There is no tool get_plan.' });

  const tooLong = await runTool(
    'get_workout_history',
    { from: '2026-01-01', to: '2026-10-30' },
    context,
  );
  assertEquals(typeof (tooLong as { error: string }).error, 'string');
  for (const day of ['yesterday', '2026-13-45', '2026-02-30']) {
    const notADay = await runTool('get_meal_log', { day }, context);
    assertEquals(typeof (notADay as { error: string }).error, 'string');
  }
});

Deno.test('reads a month of workouts at most', async () => {
  assertEquals(
    await runTool('get_workout_history', { from: '2026-10-01', to: '2026-10-31' }, context),
    [],
  );
});

const LEGS = {
  id: 3,
  name: 'Legs',
  type: null,
  active: true,
  weekdays: [1, 4],
  workout_exercises: [
    {
      exercise_id: 'Barbell_Squat',
      sets: 4,
      target_reps_min: 6,
      target_reps_max: 8,
      target_seconds: null,
      target_meters: null,
      rest_seconds: 120,
      set_targets: [
        { weightKg: 100, reps: 6 },
        { weightKg: 102.5, reps: 6 },
      ],
      position: 0,
      superset: null,
    },
    {
      exercise_id: 'Plank',
      sets: 3,
      target_reps_min: null,
      target_reps_max: null,
      target_seconds: 45,
      rest_seconds: 60,
      set_targets: null,
      target_meters: null,
      position: 1,
      superset: null,
    },
  ],
  workout_alternatives: [] as Row[],
};

// Exercises by their own names, which are English, as the library has them.
const NAMES = [
  { id: 'Barbell_Squat', name: 'Back squat', exercise_translations: [] },
  { id: 'Leg_Press', name: 'Leg press', exercise_translations: [] },
  { id: 'Plank', name: 'Plank', exercise_translations: [] },
  { id: 'Lying_Leg_Curls', name: 'Leg curl', exercise_translations: [] },
  { id: 'Pushups', name: 'Push-up', exercise_translations: [] },
];

const PUSH = {
  ...LEGS,
  id: 5,
  name: 'Push',
  weekdays: [2],
  workout_exercises: [{ ...LEGS.workout_exercises[0], exercise_id: 'Pushups' }],
};

/** Legs with the gym version in use and a knee-safe one to switch to. */
const LEGS_WITH_ALTERNATIVES = {
  ...LEGS,
  workout_alternatives: [
    { id: 11, name: 'Knee-safe', position: 2, in_use: true, exercises: null },
    {
      id: 12,
      name: null,
      position: 1,
      in_use: false,
      exercises: [
        {
          exerciseId: 'Barbell_Squat',
          sets: 4,
          target: { reps: { min: 6, max: 8 } },
        },
        {
          exerciseId: 'Lying_Leg_Curls',
          sets: 3,
          target: { reps: { min: 10, max: 12 } },
        },
      ],
    },
  ],
};

/** The user's plan and the library, and what `rpc` answers, with the calls made to it. */
function planContext(
  rpc: Record<string, { data?: unknown; error?: unknown }> = {},
  workout: Row | Row[] = LEGS,
) {
  const calls: { name: string; args: unknown }[] = [];
  // Filters by equality, but not an embedded table's, whose rows here are in the language asked
  // for, and, as PostgREST, fails the request ordered by a table it does not embed.
  const query = (rows: Record<string, unknown>[]) => {
    let columns = '';
    let error: unknown = null;
    const filters: [string, unknown][] = [];
    const result = () => ({
      data: rows.filter((row) => filters.every(([column, value]) => row[column] === value)),
      error,
    });
    const builder: Record<string, unknown> = {
      select: (selected: string) => ((columns = selected), builder),
      eq: (column: string, value: unknown) => {
        if (!column.includes('.')) filters.push([column, value]);
        return builder;
      },
      in: () => builder,
      order: (_column: string, options?: { referencedTable?: string }) => {
        if (options?.referencedTable && !columns.includes(options.referencedTable)) {
          error = { code: 'PGRST108', message: `'${options.referencedTable}' is not embedded` };
        }
        return builder;
      },
      maybeSingle: () => Promise.resolve({ data: result().data[0] ?? null, error }),
      then: (resolve: (value: unknown) => void) => resolve(result()),
    };
    return builder;
  };
  const supabase = {
    from: (table: string) => {
      const workouts = Array.isArray(workout) ? workout : [workout];
      if (table === 'workouts') return query(workouts);
      // Each alternative with its workout, as PostgREST embeds it.
      if (table === 'workout_alternatives') {
        return query(
          workouts.flatMap((w) =>
            (w.workout_alternatives as Row[]).map((a) => ({
              ...a,
              workouts: { name: w.name, type: w.type },
            })),
          ),
        );
      }
      return query(NAMES);
    },
    rpc: (name: string, args: unknown) => {
      calls.push({ name, args });
      return Promise.resolve({ data: null, error: null, ...rpc[name] });
    },
  };
  return { context: { ...context, supabase } as unknown as ToolContext, calls };
}

type Row = Record<string, unknown>;

/**
 * Exercises as search_exercises reads them, with their translations: the library by English
 * names, a few translated, and the user's own, one archived. Every query is filtered and cut to
 * its limit when it is read, as PostgREST does.
 */
function searchContext(
  language: 'en' | 'de',
  more: Row[] = [],
  /** More of the library, as `library()` takes them. */
  extra: [string, string, string?, string?][] = [],
) {
  const library = (id: string, name: string, de?: string, target_kind = 'reps') => ({
    id,
    name,
    target_kind,
    owner_id: null,
    archived_at: null,
    exercise_translations: de ? [{ language: 'de', name: de }] : [],
  });
  const own = (id: string, name: string, archived_at: string | null = null) => ({
    id,
    name,
    target_kind: 'reps',
    owner_id: 'user',
    archived_at,
    exercise_translations: [],
  });
  const exercises: Row[] = [
    library('Side_Lateral_Raise', 'Side Lateral Raise', 'Seitheben'),
    library('Barbell_Squat', 'Barbell Squat', 'Kniebeuge'),
    ...more,
    ...extra.map((args) => library(...args)),
    own('Landmine_Press', 'Landmine Press'),
    own('Old_Raise', 'Old Raise', '2026-10-01'),
  ];
  const tables: Record<string, Row[]> = {
    exercises,
    exercise_translations: exercises.flatMap((row) =>
      (row.exercise_translations as Row[]).map((t) => ({ exercise_id: row.id, ...t })),
    ),
  };
  const query = (table: string) => {
    const filters: ((row: Row) => boolean)[] = [];
    let embedded: string | undefined;
    let limit = Infinity;
    const builder: Record<string, unknown> = {
      select: () => builder,
      eq: (column: string, value: unknown) => {
        if (column === 'exercise_translations.language') embedded = value as string;
        else filters.push((row) => row[column] === value);
        return builder;
      },
      is: (column: string, value: unknown) => {
        filters.push((row) => row[column] === value);
        return builder;
      },
      not: (column: string) => {
        filters.push((row) => row[column] !== null);
        return builder;
      },
      ilike: (column: string, pattern: string) => {
        const text = pattern.replaceAll('%', '').toLowerCase();
        filters.push((row) => String(row[column]).toLowerCase().includes(text));
        return builder;
      },
      in: (column: string, values: unknown[]) => {
        filters.push((row) => values.includes(row[column]));
        return builder;
      },
      limit: (count: number) => ((limit = count), builder),
      then: (resolve: (value: unknown) => void) => {
        const rows = tables[table]
          .filter((row) => filters.every((keep) => keep(row)))
          .slice(0, limit)
          .map((row) =>
            embedded === undefined
              ? row
              : {
                  ...row,
                  exercise_translations: (row.exercise_translations as Row[]).filter(
                    (t) => t.language === embedded,
                  ),
                },
          );
        resolve({ data: rows, error: null });
      },
    };
    return builder;
  };
  return { ...context, language, supabase: { from: query } } as unknown as ToolContext;
}

/** The exercises one query finds, by their ids and names. */
const search = async (query: string, context: ToolContext) => {
  const [found] = (await runTool('search_exercises', { queries: [query] }, context)) as {
    exercises: { id: string; name: string }[];
  }[];
  return found!.exercises.map(({ id, name }) => ({ id, name }));
};

Deno.test('searches a plural that finds nothing once more without its last s', async () => {
  const [found] = (await runTool(
    'search_exercises',
    { queries: ['barbell squats'] },
    searchContext('en'),
  )) as { query: string; exercises: { id: string }[] }[];
  assertEquals(found!.query, 'barbell squats');
  assertEquals(
    found!.exercises.map((e) => e.id),
    ['Barbell_Squat'],
  );
});

Deno.test('names the target each exercise found takes', async () => {
  const found = (await runTool(
    'search_exercises',
    { queries: ['squat', 'plank'] },
    searchContext('en', [], [['Plank', 'Plank', undefined, 'time']]),
  )) as { exercises: unknown }[];
  assertEquals(
    found.map((result) => result.exercises),
    [
      [{ id: 'Barbell_Squat', name: 'Barbell Squat', target: 'reps' }],
      [{ id: 'Plank', name: 'Plank', target: 'seconds' }],
    ],
  );
});

Deno.test('searches for several exercises at once, each by its query', async () => {
  const found = await runTool(
    'search_exercises',
    { queries: ['lateral raise', 'Lateral Raise', 'squat'] },
    searchContext('en'),
  );
  assertEquals(
    (found as { query: string }[]).map((result) => result.query),
    ['lateral raise', 'squat'],
  );
});

Deno.test("finds exercises by their English name, named in the user's language", async () => {
  assertEquals(await search('lateral raise', searchContext('en')), [
    { id: 'Side_Lateral_Raise', name: 'Side Lateral Raise' },
  ]);
  assertEquals(await search('lateral raise', searchContext('de')), [
    { id: 'Side_Lateral_Raise', name: 'Seitheben' },
  ]);
  assertEquals(await search('kniebeuge', searchContext('de')), [
    { id: 'Barbell_Squat', name: 'Kniebeuge' },
  ]);
});

Deno.test(
  "finds the user's own exercises first, among many of the library, none archived",
  async () => {
    const presses = Array.from({ length: 40 }, (_, i) => ({
      id: `Press_${i}`,
      name: `Machine Press ${i}`,
      owner_id: null,
      archived_at: null,
      exercise_translations: [],
    }));
    const found = (await search('press', searchContext('en', presses))) as {
      id: string;
      name: string;
    }[];

    assertEquals(found.length, 10);
    assertEquals(found[0], { id: 'Landmine_Press', name: 'Landmine Press' });
    assertEquals(
      ((await search('raise', searchContext('en'))) as { id: string }[]).map((e) => e.id),
      ['Side_Lateral_Raise'],
    );
  },
);

Deno.test('ranks the exercise named as searched first, then names starting so', async () => {
  const squats = ['Front Squat', 'Squat Jump', 'Squat'].map((name) => ({
    id: name.replaceAll(' ', '_'),
    name,
    owner_id: null,
    archived_at: null,
    exercise_translations: [],
  }));
  const found = (await search('squat', searchContext('en', squats))) as { name: string }[];

  assertEquals(
    found.map((e) => e.name),
    ['Squat', 'Squat Jump', 'Barbell Squat', 'Front Squat'],
  );
});

Deno.test(
  "reads the plan with its exercises, their targets, rest and the sets' own targets",
  async () => {
    const { context } = planContext();
    assertEquals(await runTool('get_workouts', {}, context), [
      {
        id: 3,
        name: 'Legs',
        weekdays: [1, 4],
        exercises: [
          {
            id: 'Barbell_Squat',
            name: 'Back squat',
            sets: 4,
            target: { reps: { min: 6, max: 8 } },
            restSeconds: 120,
            setTargets: [
              { weightKg: 100, reps: 6 },
              { weightKg: 102.5, reps: 6 },
            ],
          },
          { id: 'Plank', name: 'Plank', sets: 3, target: { seconds: 45 }, restSeconds: 60 },
        ],
      },
    ]);
  },
);

Deno.test('tells Bite how a change keeps supersets, for every tool that changes exercises', () => {
  // The tools that take EDIT, by its swaps, wherever their arguments hold it.
  const editing = toolDefinitions().filter((tool) =>
    JSON.stringify(tool.parameters).includes('"swaps"'),
  );
  assertEquals(
    editing.map((tool) => tool.name),
    ['propose_workout_change', 'propose_alternative'],
  );
  for (const { name, description } of editing) {
    assertEquals(description.includes("takes the other's place in its superset"), true, name);
    assertEquals(description.includes('${'), false, name);
  }
});

Deno.test('reads which exercises are in a superset, in use and in an alternative', async () => {
  const { context } = planContext(
    {},
    {
      ...LEGS,
      workout_exercises: LEGS.workout_exercises.map((e) => ({ ...e, superset: 1 })),
      workout_alternatives: [
        { id: 11, name: 'Gym', position: 1, in_use: true, exercises: null },
        {
          id: 12,
          name: null,
          position: 2,
          in_use: false,
          exercises: [
            { exerciseId: 'Plank', sets: 2, target: { seconds: 30 }, restSeconds: 60, superset: 1 },
            {
              exerciseId: 'Barbell_Squat',
              sets: 2,
              target: { seconds: 30 },
              restSeconds: 60,
              superset: 1,
            },
          ],
        },
      ],
    },
  );
  const [legs] = (await runTool('get_workouts', {}, context)) as {
    exercises: { superset?: number }[];
    alternatives: { exercises?: { superset?: number }[] }[];
  }[];
  assertEquals(
    legs?.exercises.map((e) => e.superset),
    [1, 1],
  );
  assertEquals(
    legs?.alternatives[1]?.exercises?.map((e) => e.superset),
    [1, 1],
  );
});

Deno.test("reads a workout's alternatives, and the exercises of those not in use", async () => {
  const { context } = planContext(
    {},
    {
      ...LEGS,
      workout_alternatives: [
        { id: 11, name: 'Gym', position: 1, in_use: true, exercises: null },
        {
          id: 12,
          name: null,
          position: 2,
          in_use: false,
          exercises: [
            {
              exerciseId: 'Barbell_Squat',
              sets: 2,
              target: { reps: { min: 6, max: 8 } },
              restSeconds: 150,
              setTargets: [{ weightKg: 100, reps: 6 }],
            },
            { exerciseId: 'Plank', sets: 2, target: { seconds: 30 }, restSeconds: 45 },
          ],
        },
      ],
    },
  );
  const [legs] = (await runTool('get_workouts', {}, context)) as Record<string, unknown>[];
  assertEquals(legs.alternatives, [
    { id: 11, name: 'Gym', inUse: true },
    {
      id: 12,
      name: 'Alternative 2',
      inUse: false,
      exercises: [
        {
          id: 'Barbell_Squat',
          name: 'Back squat',
          sets: 2,
          target: { reps: { min: 6, max: 8 } },
          restSeconds: 150,
          setTargets: [{ weightKg: 100, reps: 6 }],
        },
        { id: 'Plank', name: 'Plank', sets: 2, target: { seconds: 30 }, restSeconds: 45 },
      ],
    },
  ]);
});

const SWAP = {
  replace: 'Barbell_Squat',
  with: 'Leg_Press',
  sets: 3,
  target: { reps: { min: 10, max: 12 } },
  why: 'Easier on the knee',
};

Deno.test('proposes changes to several workouts in one card, as data', async () => {
  const { context, calls } = planContext(
    {
      propose_coach_workouts: { data: 41 },
    },
    [LEGS, PUSH],
  );
  const result = await runTool(
    'propose_workout_change',
    {
      workouts: [
        {
          workoutId: 3,
          swaps: [SWAP],
          remove: [{ exerciseId: 'Plank', why: 'Done at home' }],
        },
        {
          workoutId: 5,
          add: [
            {
              exerciseId: 'Lying_Leg_Curls',
              sets: 3,
              target: { reps: { min: 10, max: 12 } },
              why: 'More legs',
            },
          ],
        },
      ],
    },
    context,
  );

  // The database builds each workout from the one it has (propose_coach_workouts()).
  assertEquals(calls, [
    {
      name: 'propose_coach_workouts',
      args: {
        thread_id: 7,
        edits: [
          {
            workoutId: 3,
            swaps: [
              {
                replace: 'Barbell_Squat',
                with: 'Leg_Press',
                sets: 3,
                target: { reps: { min: 10, max: 12 } },
              },
            ],
            remove: ['Plank'],
            add: [],
          },
          {
            workoutId: 5,
            swaps: [],
            remove: [],
            add: [
              {
                exerciseId: 'Lying_Leg_Curls',
                sets: 3,
                target: { reps: { min: 10, max: 12 } },
              },
            ],
          },
        ],
        today: '2026-10-30',
      },
    },
  ]);
  // Words and numbers the app formats, as the card is kept with the message.
  assertEquals(result, {
    proposal: {
      kind: 'workouts',
      id: 41,
      workouts: [
        {
          workout: { name: 'Legs', type: null },
          weekdays: [1, 4],
          swaps: [
            {
              from: 'Back squat',
              to: 'Leg press',
              sets: 3,
              target: { reps: { min: 10, max: 12 } },
              why: 'Easier on the knee',
            },
          ],
          removed: [{ name: 'Plank', why: 'Done at home' }],
          added: [],
        },
        {
          workout: { name: 'Push', type: null },
          weekdays: [2],
          swaps: [],
          removed: [],
          added: [
            {
              name: 'Leg curl',
              sets: 3,
              target: { reps: { min: 10, max: 12 } },
              why: 'More legs',
            },
          ],
        },
      ],
    },
  });
});

Deno.test('says why a proposal was refused, for the model to correct it', async () => {
  const swap = { ...SWAP, replace: 'Plank', target: { seconds: 30 } };
  const change = { workouts: [{ workoutId: 3, swaps: [swap] }] };
  const { context, calls } = planContext({
    propose_coach_workouts: { error: { code: 'BB007' } },
  });
  const unsuited = await runTool('propose_workout_change', change, context);
  assertEquals((unsuited as { error: string }).error.startsWith('A target does not suit'), true);
  const { context: emptied } = planContext({
    propose_coach_workouts: { error: { code: 'BB008' } },
  });
  const empty = await runTool('propose_workout_change', change, emptied);
  assertEquals((empty as { error: string }).error.startsWith('A workout needs at least one'), true);
  const { context: missing } = planContext({
    propose_coach_workouts: { error: { code: 'BB039' } },
  });
  const notInIt = await runTool('propose_workout_change', change, missing);
  assertEquals((notInIt as { error: string }).error.startsWith('An exercise to replace'), true);

  // An exercise that does not exist, or a workout that is not the user's, is found before
  // anything is proposed.
  const made = calls.length;
  const unknown = await runTool(
    'propose_workout_change',
    {
      workouts: [{ workoutId: 3, add: [{ ...SWAP, exerciseId: 'Moon_Walk' }] }],
    },
    context,
  );
  assertEquals(unknown, {
    error: 'There is no exercise Moon_Walk; find it with search_exercises.',
  });
  const theirs = await runTool(
    'propose_workout_change',
    {
      workouts: [{ workoutId: 9 }],
    },
    context,
  );
  // Each workout once, as the database takes them.
  const twice = await runTool(
    'propose_workout_change',
    { workouts: [{ workoutId: 3, swaps: [SWAP] }, { workoutId: 3 }] },
    context,
  );
  assertEquals((twice as { error: string }).error.includes('each workout once'), true);
  assertEquals(theirs, { error: "That workout is not the user's." });
  assertEquals(calls.length, made);
});

Deno.test('proposes a first alternative, naming the version in use too', async () => {
  // The database names the alternative it is made from, as applying names it.
  const { context, calls } = planContext({
    propose_coach_alternative: { data: { id: 42, from: { name: 'Gym', position: 1 } } },
  });
  const result = await runTool(
    'propose_alternative',
    { workoutId: 3, name: ' Knee-safe ', currentName: 'Gym', swaps: [SWAP] },
    context,
  );
  assertEquals(calls, [
    {
      name: 'propose_coach_alternative',
      args: {
        thread_id: 7,
        workout_id: 3,
        name: 'Knee-safe',
        current_name: 'Gym',
        edit: {
          swaps: [
            {
              replace: 'Barbell_Squat',
              with: 'Leg_Press',
              sets: 3,
              target: { reps: { min: 10, max: 12 } },
            },
          ],
          remove: [],
          add: [],
        },
        today: '2026-10-30',
      },
    },
  ]);
  assertEquals(result, {
    proposal: {
      kind: 'alternative',
      id: 42,
      workout: { name: 'Legs', type: null },
      from: { name: 'Gym', position: 1 },
      to: 'Knee-safe',
      swaps: [
        {
          from: 'Back squat',
          to: 'Leg press',
          sets: 3,
          target: { reps: { min: 10, max: 12 } },
          why: 'Easier on the knee',
        },
      ],
      removed: [],
      added: [],
    },
  });
});

Deno.test(
  'says when the plan stops an alternative, so that the model does not ask to retry',
  async () => {
    for (const [code, start] of [
      ['BB051', 'That workout or alternative waits for premium'],
      ['BB052', 'The user has added as many alternatives as their plan allows'],
    ] as const) {
      const { context } = planContext(
        { propose_coach_alternative: { error: { code } } },
        LEGS_WITH_ALTERNATIVES,
      );
      const refused = await runTool(
        'propose_alternative',
        { workoutId: 3, name: 'Home', remove: [{ exerciseId: 'Plank', why: 'x' }] },
        context,
      );
      assertEquals((refused as { error: string }).error.startsWith(start), true);
    }
  },
);

Deno.test('proposes an alternative made from the one in use, which keeps its name', async () => {
  const { context, calls } = planContext(
    { propose_coach_alternative: { error: { code: 'BB049' } } },
    LEGS_WITH_ALTERNATIVES,
  );
  const named = await runTool(
    'propose_alternative',
    { workoutId: 3, name: 'Gym', remove: [{ exerciseId: 'Plank', why: 'x' }] },
    context,
  );
  assertEquals(
    (named as { error: string }).error.startsWith('The workout has an alternative'),
    true,
  );
  // The database leaves the version in use as it is named.
  assertEquals((calls[0]!.args as { current_name: string }).current_name, '');

  const { context: made } = planContext(
    { propose_coach_alternative: { data: { id: 43, from: { name: 'Knee-safe', position: 2 } } } },
    LEGS_WITH_ALTERNATIVES,
  );
  const result = (await runTool(
    'propose_alternative',
    {
      workoutId: 3,
      name: 'Hotel',
      currentName: 'Gym',
      remove: [{ exerciseId: 'Plank', why: 'x' }],
    },
    made,
  )) as { proposal: { from: unknown } };
  assertEquals(result.proposal.from, { name: 'Knee-safe', position: 2 });
});

Deno.test('proposes a switch back, with the exercises it brings back', async () => {
  // The database gives what applying switches between, by the exercises' ids.
  const { context, calls } = planContext(
    {
      propose_coach_alternative_switch: {
        data: {
          id: 44,
          from: { name: 'Knee-safe', position: 2 },
          to: { name: null, position: 1 },
          back: ['Lying_Leg_Curls'],
          empty: false,
        },
      },
    },
    LEGS_WITH_ALTERNATIVES,
  );
  const result = await runTool(
    'propose_alternative_switch',
    {
      alternativeId: 12,
    },
    context,
  );
  assertEquals(calls, [
    {
      name: 'propose_coach_alternative_switch',
      args: { thread_id: 7, alternative_id: 12, today: '2026-10-30' },
    },
  ]);
  assertEquals(result, {
    proposal: {
      kind: 'alternative_switch',
      id: 44,
      workout: { name: 'Legs', type: null },
      from: { name: 'Knee-safe', position: 2 },
      to: { name: null, position: 1 },
      back: ['Leg curl'],
      empty: false,
    },
  });

  // One that is not the user's is not proposed.
  const made = calls.length;
  assertEquals(await runTool('propose_alternative_switch', { alternativeId: 99 }, context), {
    error: 'There is no such alternative; take its id from get_workouts.',
  });
  assertEquals(calls.length, made);
});

Deno.test('proposes targets, with the ones in use for the card', async () => {
  const { context, calls } = planContext({
    propose_coach_change: { data: 42 },
    my_nutrition_targets: { data: { calories: 1900, protein_g: 130, carbs_g: 200, fat_g: 60 } },
  });
  const to = { calories: 2100, proteinG: 150, carbsG: 210, fatG: 70 };
  const result = await runTool('propose_targets_change', to, context);

  assertEquals(calls.find((call) => call.name === 'propose_coach_change')?.args, {
    thread_id: 7,
    kind: 'targets',
    change: to,
    today: '2026-10-30',
  });
  assertEquals(result, {
    proposal: {
      kind: 'targets',
      id: 42,
      from: { calories: 1900, proteinG: 130, carbsG: 200, fatG: 60 },
      to,
    },
  });
  const { context: floored } = planContext({ propose_coach_change: { error: { code: 'BB037' } } });
  assertEquals(await runTool('propose_targets_change', { ...to, calories: 1100 }, floored), {
    error: "The calories are under the user's calorie floor.",
  });
});

Deno.test('leaves the targets in use off the card when they cannot be read', async () => {
  const { context } = planContext({
    propose_coach_change: { data: 43 },
    my_nutrition_targets: { error: { code: '57014', message: 'timeout' } },
  });
  const to = { calories: 2100, proteinG: 150, carbsG: 210, fatG: 70 };

  // Not "none": the card cannot say what they were.
  assertEquals(await runTool('propose_targets_change', to, context), {
    proposal: { kind: 'targets', id: 43, to },
  });
});

const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'];

/**
 * The user's foods as search_foods() finds them, and add_coach_meal_card() as the database takes
 * it: refused, as PostgREST and Postgres refuse them, for arguments the function does not have, a
 * meal that is not one, an item that names no food or two, grams out of range, or a day that cannot
 * be logged (BB020); or as `refusal` says.
 */
function mealContext(
  foods: Record<string, Food[]>,
  { refusal, localTime }: { refusal?: { code: string }; localTime?: string } = {},
) {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const fail = (code: string) => Promise.resolve({ data: null, error: { code, message: code } });
  const rpc = (name: string, args: Record<string, unknown>) => {
    calls.push({ name, args });
    const names = Object.keys(args).sort().join(',');
    if (name === 'search_foods') {
      if (names !== 'language,query') return fail('PGRST202');
      return Promise.resolve({ data: foods[args.query as string] ?? [], error: null });
    }
    if (name !== 'add_coach_meal_card' || names !== 'day,items,meal,thread_id') {
      return fail('PGRST202');
    }
    if (!MEALS.includes(args.meal as string)) return fail('22P02');
    const items = args.items as Record<string, unknown>[];
    if (!Array.isArray(items) || items.length < 1 || items.length > MAX_ESTIMATE_ITEMS)
      return fail('22023');
    for (const item of items) {
      const named = ['food_id', 'custom_food_id', 'recipe_id'].filter((key) => key in item);
      const values = ['name', 'kcal', 'protein_g', 'carbs_g', 'fat_g'].every(
        (key) => item[key] !== undefined && item[key] !== null,
      );
      if (named.length > 1 || (named.length === 0 && !values)) return fail('23502');
      const grams = item.grams as number;
      if (typeof grams !== 'number' || !(grams > 0 && grams <= 5000)) return fail('23514');
    }
    const day = Date.parse(`${args.day}T00:00:00Z`);
    const today = Date.parse(`${context.today}T00:00:00Z`);
    if (!(day >= today - 8 * 86_400_000 && day <= today + 86_400_000)) return fail('BB020');
    if (refusal) return fail(refusal.code);
    return Promise.resolve({ data: 51, error: null });
  };
  return {
    context: {
      ...context,
      supabase: { rpc },
      ...(localTime && { localTime }),
    } as unknown as ToolContext,
    calls,
  };
}

const CHICKEN = {
  name: 'Chicken breast',
  searchName: 'Chicken breast, grilled',
  grams: 150,
  confidence: 0.8,
  per100: { kcal: 165, proteinG: 31, carbsG: 0, fatG: 3.6 },
};
const RICE = {
  name: 'Rice',
  searchName: 'Rice, boiled',
  grams: 180,
  confidence: 0.7,
  per100: { kcal: 130, proteinG: 2.7, carbsG: 28, fatG: 0.3 },
};
const LIBRARY_RICE = food({ food_id: 'C352032', name: 'Rice, boiled' }, 117);

Deno.test('keeps a meal card of the matched foods, and gives the card as data', async () => {
  const { context, calls } = mealContext({ 'Rice, boiled': [LIBRARY_RICE] });

  const result = await runTool(
    'log_meal_card',
    { meal: 'dinner', items: [CHICKEN, RICE], note: 'A solid plate.' },
    context,
  );

  // Searched as the user, then kept as log_meal_estimate() takes it: the found food by its id, and
  // the one the library did not have by its search name with the model's values.
  assertEquals(
    calls.map((call) => call.name),
    ['search_foods', 'search_foods', 'add_coach_meal_card'],
  );
  assertEquals(calls[2].args, {
    thread_id: 7,
    day: '2026-10-30',
    meal: 'dinner',
    items: [
      {
        name: 'Chicken breast, grilled',
        grams: 150,
        kcal: 165,
        protein_g: 31,
        carbs_g: 0,
        fat_g: 3.6,
      },
      { food_id: 'C352032', grams: 180 },
    ],
  });
  assertEquals(result, {
    mealCard: {
      id: 51,
      day: '2026-10-30',
      meal: 'dinner',
      items: [
        { ...CHICKEN, estimated: true },
        {
          ...RICE,
          food: { ref: { kind: 'library', id: 'C352032' }, name: 'Rice, boiled' },
          per100: { kcal: 117, proteinG: 10, carbsG: 20, fatG: 5 },
          estimated: false,
        },
      ],
      note: 'A solid plate.',
    },
  });
});

Deno.test(
  'keeps an own food of exactly the search name by its name, and another by its id',
  async () => {
    const { context, calls } = mealContext({
      'Chicken breast, grilled': [
        food({ custom_food_id: 12, name: 'Chicken breast, grilled' }, 160),
      ],
      'Rice, boiled': [food({ custom_food_id: 13, name: 'Rice, boiled (mine)' }, 125)],
    });

    const result = await runTool('log_meal_card', { items: [CHICKEN, RICE] }, context);

    // The own food logging may have made is found by its name, or made again when it is gone
    // (log_meal_estimate()); the one the user named otherwise is theirs, by its id.
    assertEquals(calls[2].args.items, [
      {
        name: 'Chicken breast, grilled',
        grams: 150,
        kcal: 160,
        protein_g: 10,
        carbs_g: 20,
        fat_g: 5,
      },
      { custom_food_id: 13, grams: 180 },
    ]);
    const { items } = (result as { mealCard: { items: { food?: unknown }[] } }).mealCard;
    assertEquals(items[0].food, {
      ref: { kind: 'custom', id: 12 },
      name: 'Chicken breast, grilled',
    });
  },
);

Deno.test(
  "takes the meal from the time of day when the user named none, and today's day",
  async () => {
    const { context, calls } = mealContext({}, { localTime: '08:15' });
    const result = await runTool('log_meal_card', { items: [RICE] }, context);
    assertEquals((result as { mealCard: { meal: string } }).mealCard.meal, 'breakfast');
    assertEquals(calls.at(-1)?.args.day, '2026-10-30');

    // Without the time, as an app from before it sends none, a snack.
    const { context: timeless } = mealContext({});
    const snack = await runTool('log_meal_card', { items: [RICE], day: '2026-10-29' }, timeless);
    const { meal, day } = (snack as { mealCard: { meal: string; day: string } }).mealCard;
    assertEquals({ meal, day }, { meal: 'snack', day: '2026-10-29' });
  },
);

Deno.test('refuses a day that cannot be logged before searching anything', async () => {
  const { context, calls } = mealContext({});
  for (const day of ['2026-10-31', '2026-10-22']) {
    assertEquals(await runTool('log_meal_card', { items: [RICE], day }, context), {
      error: 'Meals are logged for today and up to 7 days back.',
    });
  }
  assertEquals(calls, []);
});

Deno.test('answers a wrong meal card with what is wrong, for the model to correct', async () => {
  const { context, calls } = mealContext({});
  for (const args of [
    { items: [] },
    { items: Array(13).fill(RICE) },
    { items: [RICE], meal: 'brunch' },
    { items: [{ ...RICE, grams: -1 }] },
  ]) {
    const wrong = await runTool('log_meal_card', args, context);
    assertEquals(typeof (wrong as { error: string }).error, 'string');
  }
  assertEquals(calls, []);
});

Deno.test('says why the database refused a meal card', async () => {
  const { context } = mealContext({}, { refusal: { code: 'BB038' } });
  assertEquals(await runTool('log_meal_card', { items: [RICE] }, context), {
    error: 'The user has had too many meal cards today; ask them to log it in Nutrition.',
  });
  const { context: full } = mealContext({}, { refusal: { code: 'BB024' } });
  const error = (await runTool('log_meal_card', { items: [RICE] }, full)) as { error: string };
  assertEquals(error.error.startsWith('The user has as many foods of their own'), true);
});

Deno.test('offers Bite no tool that proposes a change the app has no card for', () => {
  assertEquals(PROPOSAL_KINDS, [
    'workouts',
    'alternative',
    'alternative_switch',
    'targets',
    'food_log',
    'recipe',
    'favourites',
    'note',
    'note_archive',
    'weight',
    'measurements',
    'new_workout',
    'workout_archive',
    'recipe_change',
  ]);
  for (const kind of PROPOSAL_KINDS) {
    assertEquals((SHOWN_PROPOSAL_KINDS as readonly string[]).includes(kind), true, kind);
  }
});

/** Runs propose_food_log_change. */
const proposeFoodLog = (args: unknown, context: ToolContext) =>
  runTool('propose_food_log_change', args, context);

type Entry = {
  id: number;
  user: string;
  day: string;
  meal: string;
  grams: number;
  kcal: number;
  kcal_per_100g: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  food_id: string | null;
  custom_foods: { name: string } | null;
  recipes: { name: string } | null;
};

/** The user's entries, as row level security lets them read them, and another user's. */
const ENTRIES: Entry[] = [
  {
    id: 21,
    user: 'me',
    day: '2026-10-30',
    meal: 'lunch',
    grams: 300,
    kcal: 798,
    kcal_per_100g: 266,
    protein_g: 33,
    carbs_g: 99,
    fat_g: 30,
    food_id: 'C100',
    custom_foods: null,
    recipes: null,
  },
  {
    id: 22,
    user: 'me',
    day: '2026-10-30',
    meal: 'snack',
    grams: 50,
    kcal: 268,
    kcal_per_100g: 536,
    protein_g: 3,
    carbs_g: 30,
    fat_g: 15,
    food_id: null,
    custom_foods: { name: 'Chocolate bar' },
    recipes: null,
  },
  {
    id: 23,
    user: 'someone else',
    day: '2026-10-30',
    meal: 'dinner',
    grams: 80,
    kcal: 100,
    kcal_per_100g: 125,
    protein_g: 1,
    carbs_g: 1,
    fat_g: 1,
    food_id: 'C100',
    custom_foods: null,
    recipes: null,
  },
];

const ENTRY_COLUMNS = [
  'id',
  'day',
  'meal',
  'grams',
  'kcal',
  'kcal_per_100g',
  'protein_g',
  'carbs_g',
  'fat_g',
  'food_id',
  'custom_foods (name)',
  'recipes (name)',
];

/**
 * The food log as the user reads it, and propose_coach_change() as the database takes a food log
 * change, refusing as PostgREST and Postgres do: arguments the function does not have (PGRST202),
 * a kind or meal that is not one (22P02), a list of the wrong length or shape, or a change that
 * changes nothing (22023), an entry twice (BB045) or not the user's (BB044), a day that cannot be
 * logged (BB020) and grams out of range (23514). Its arguments are sent as JSON, which drops what
 * is undefined.
 */
function foodLogContext(
  overrides: Partial<ToolContext> = {},
  {
    entries = ENTRIES,
    storedEntries,
  }: {
    /** All entries, the user's and another's. */
    entries?: Entry[];
    /** The user's entries as propose_coach_change() finds them, if they changed meanwhile. */
    storedEntries?: Entry[];
  } = {},
) {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const fail = (code: string) => Promise.resolve({ data: null, error: { code, message: code } });
  const mine = entries.filter((entry) => entry.user === 'me');
  const proposals: Record<string, unknown>[] = [];
  const from = (table: string) => {
    let error: unknown = null;
    let rows: Record<string, unknown>[] =
      table === 'meal_entries'
        ? mine
        : table === 'coach_proposals'
          ? proposals
          : [{ food_id: 'C100', language: 'en', name: 'Pizza' }];
    const builder: Record<string, unknown> = {
      select: (columns: string) => {
        const unknown = columns
          .split(', ')
          .filter((c) => table === 'meal_entries' && !ENTRY_COLUMNS.includes(c));
        if (unknown.length) {
          error = { code: '42703', message: `${unknown[0]} does not exist` };
        }
        return builder;
      },
      eq: (column: string, value: unknown) => {
        rows = rows.filter((row) => row[column] === value);
        return builder;
      },
      in: (column: string, values: unknown[]) => {
        rows = rows.filter((row) => values.includes(row[column]));
        return builder;
      },
      order: () => builder,
      single: () =>
        Promise.resolve(
          rows.length === 1
            ? { data: rows[0], error: null }
            : { data: null, error: { code: 'PGRST116', message: 'not one row' } },
        ),
      then: (resolve: (value: unknown) => void) => resolve({ data: error ? null : rows, error }),
    };
    return builder;
  };
  const rpc = (name: string, sent: Record<string, unknown>) => {
    const args = JSON.parse(JSON.stringify(sent));
    calls.push({ name, args });
    if (name !== 'propose_coach_change') return fail('PGRST202');
    if (Object.keys(args).sort().join(',') !== 'change,kind,thread_id,today') {
      return fail('PGRST202');
    }
    if (!['workout', 'targets', 'food_log'].includes(args.kind)) {
      return fail('22P02');
    }
    const changes = args.change?.changes;
    if (!Array.isArray(changes) || changes.length < 1 || changes.length > 10) {
      return fail('22023');
    }
    for (const change of changes) {
      const keys = Object.keys(change);
      const changed = keys.filter((key) => ['day', 'meal', 'grams'].includes(key));
      if (
        typeof change.entryId !== 'number' ||
        keys.some((key) => !['entryId', 'day', 'meal', 'grams', 'remove'].includes(key)) ||
        ('remove' in change ? change.remove !== true || changed.length : !changed.length)
      ) {
        return fail('22023');
      }
      if (change.meal !== undefined && !MEALS.includes(change.meal)) {
        return fail('22P02');
      }
    }
    const ids = changes.map((change: { entryId: number }) => change.entryId);
    if (new Set(ids).size !== ids.length) return fail('BB045');
    const found = ids.map((id: number) =>
      (storedEntries ?? entries).find((entry) => entry.id === id && entry.user === 'me'),
    );
    if (found.some((entry: unknown) => !entry)) return fail('BB044');
    for (const [i, change] of changes.entries()) {
      const entry = found[i]!;
      if (
        !change.remove &&
        (change.day ?? entry.day) === entry.day &&
        (change.meal ?? entry.meal) === entry.meal &&
        (change.grams ?? entry.grams) === entry.grams
      ) {
        return fail('22023');
      }
      const day = Date.parse(`${change.day ?? entry.day}T00:00:00Z`);
      const today = Date.parse(`${args.today}T00:00:00Z`);
      if (!(day >= today - 8 * 86_400_000 && day <= today + 86_400_000)) {
        return fail('BB020');
      }
      if (change.grams !== undefined && !(change.grams > 0 && change.grams <= 5000)) {
        return fail('23514');
      }
    }
    // Kept filled in, as food_log_change() does, with the entries as they were.
    proposals.push({
      id: 61,
      change: {
        changes: changes.map((change: Record<string, unknown>, i: number) => {
          const entry = found[i]!;
          return change.remove
            ? { entryId: entry.id, remove: true }
            : {
                entryId: entry.id,
                day: change.day ?? entry.day,
                meal: change.meal ?? entry.meal,
                grams:
                  change.grams === undefined
                    ? entry.grams
                    : Math.round((change.grams as number) * 10) / 10,
              };
        }),
      },
      before: found.map((entry) => {
        const { id, day, meal, grams, kcal_per_100g } = entry!;
        return { id, day, meal, grams, kcal_per_100g };
      }),
    });
    return Promise.resolve({ data: 61, error: null });
  };
  return {
    context: {
      ...context,
      supabase: { from, rpc },
      ...overrides,
    } as unknown as ToolContext,
    calls,
  };
}

Deno.test('gives each entry of the meal log its id, for Bite to name it by', async () => {
  const { context } = foodLogContext();
  const log = (await runTool('get_meal_log', { day: '2026-10-30' }, context)) as {
    id: number;
    food: string;
  }[];
  assertEquals(
    log.map(({ id, food }) => ({ id, food })),
    [
      { id: 21, food: 'Pizza' },
      { id: 22, food: 'Chocolate bar' },
    ],
  );
});

Deno.test('proposes moving and removing entries, and gives the card as data', async () => {
  const { context, calls } = foodLogContext();

  const result = await proposeFoodLog(
    {
      changes: [
        { entryId: 21, meal: 'dinner' },
        { entryId: 22, remove: true },
      ],
    },
    context,
  );

  assertEquals(calls, [
    {
      name: 'propose_coach_change',
      args: {
        thread_id: 7,
        kind: 'food_log',
        change: {
          changes: [
            { entryId: 21, meal: 'dinner' },
            {
              entryId: 22,
              remove: true,
            },
          ],
        },
        today: '2026-10-30',
      },
    },
  ]);
  assertEquals(result, {
    proposal: {
      kind: 'food_log',
      id: 61,
      changes: [
        {
          food: 'Pizza',
          from: { day: '2026-10-30', meal: 'lunch', grams: 300, kcal: 798 },
          to: { day: '2026-10-30', meal: 'dinner', grams: 300, kcal: 798 },
        },
        {
          food: 'Chocolate bar',
          from: { day: '2026-10-30', meal: 'snack', grams: 50, kcal: 268 },
        },
      ],
    },
  });
});

Deno.test('shows new grams on the card with what they add', async () => {
  const { context } = foodLogContext();
  const result = await proposeFoodLog(
    { changes: [{ entryId: 22, grams: 25.04, day: '2026-10-29' }] },
    context,
  );
  const { changes } = (result as { proposal: { changes: { to: unknown }[] } }).proposal;
  // As the entry keeps the grams, to a tenth.
  assertEquals(changes[0].to, {
    day: '2026-10-29',
    meal: 'snack',
    grams: 25,
    kcal: 134,
  });
});

Deno.test('works out the calories on the card as the food log does', async () => {
  const sauce = {
    ...ENTRIES[1],
    id: 24,
    grams: 3,
    kcal: 10,
    kcal_per_100g: 333,
    custom_foods: { name: 'Sauce' },
  };
  const { context } = foodLogContext({}, { entries: [sauce] });
  const result = await proposeFoodLog({ changes: [{ entryId: 24, grams: 300 }] }, context);
  const [change] = (result as { proposal: { changes: { from: unknown; to: unknown }[] } }).proposal
    .changes;
  // From the values per 100 g, not by scaling the rounded 10 kcal, which would show 1000.
  assertEquals(change.from, { day: '2026-10-30', meal: 'snack', grams: 3, kcal: 10 });
  assertEquals(change.to, { day: '2026-10-30', meal: 'snack', grams: 300, kcal: 999 });
});

Deno.test(
  'shows the change as the database kept it, though the entry changed meanwhile',
  async () => {
    // The user moved the pizza to dinner in Nutrition while Bite answered.
    const moved = ENTRIES.map((entry) => (entry.id === 21 ? { ...entry, meal: 'dinner' } : entry));
    const { context } = foodLogContext({}, { storedEntries: moved });
    const result = await proposeFoodLog({ changes: [{ entryId: 21, grams: 150 }] }, context);
    assertEquals(result, {
      proposal: {
        kind: 'food_log',
        id: 61,
        changes: [
          {
            food: 'Pizza',
            from: { day: '2026-10-30', meal: 'dinner', grams: 300, kcal: 798 },
            to: { day: '2026-10-30', meal: 'dinner', grams: 150, kcal: 399 },
          },
        ],
      },
    });
  },
);

Deno.test('proposes no food log change for a message without words', async () => {
  const { context, calls } = foodLogContext({ hasText: false });
  const result = await proposeFoodLog({ changes: [{ entryId: 21, remove: true }] }, context);
  assertEquals(
    (result as { error: string }).error.startsWith('The user asked for no change'),
    true,
  );
  assertEquals(calls, []);
});

Deno.test("passes on the database's refusal of an entry that is not the user's", async () => {
  const { context } = foodLogContext();
  assertEquals(
    await proposeFoodLog(
      {
        changes: [{ entryId: 23, remove: true }],
      },
      context,
    ),
    {
      error: "An entry is not in the user's food log; take the ids from get_meal_log.",
    },
  );
});

Deno.test(
  'answers a wrong food log change with what is wrong, for the model to correct',
  async () => {
    const { context, calls } = foodLogContext();
    for (const changes of [
      [],
      [{ entryId: 21 }],
      [{ entryId: 21, remove: true, grams: 100 }],
      [{ entryId: 21, meal: 'brunch' }],
      [{ entryId: 21, grams: 0 }],
      [
        { entryId: 21, meal: 'dinner' },
        { entryId: 21, grams: 100 },
      ],
      Array.from({ length: MAX_FOOD_LOG_CHANGES + 1 }, (_, i) => ({
        entryId: i + 1,
        remove: true,
      })),
    ]) {
      const wrong = await proposeFoodLog({ changes }, context);
      assertEquals(typeof (wrong as { error: string }).error, 'string');
    }
    assertEquals(calls, []);
    // The database refuses a day that cannot be logged, by its own today.
    for (const day of ['2026-11-01', '2026-10-21']) {
      assertEquals(
        await proposeFoodLog(
          {
            changes: [{ entryId: 21, day }],
          },
          context,
        ),
        {
          error:
            'Meals are logged for today and up to 7 days back; an entry on another day, or moved to one, cannot be changed.',
        },
      );
    }
  },
);

Deno.test('says why the database refused a food log change', async () => {
  const { context } = foodLogContext();
  assertEquals(
    await proposeFoodLog(
      {
        changes: [{ entryId: 21, meal: 'lunch' }],
      },
      context,
    ),
    {
      error: 'Each change must change its entry: another day, meal or grams, or its removal.',
    },
  );
});

/**
 * The notebook as the note tools write it: whether the snapshot found saving from chats on
 * (`saves`, unknown when undefined), and what writing a note gives, with what each write sent.
 */
function noteContext(
  saves: boolean | undefined,
  written: { data?: unknown; error?: unknown } = {
    data: { id: 9, category: 'allergy', text: 'Allergic to kiwi' },
  },
  held: { id: number } | null = null,
) {
  const searched: string[] = [];
  const writes: { op: string; values?: unknown; filters: [string, unknown][] }[] = [];
  const supabase = {
    from: () => {
      const write = { op: '', values: undefined as unknown, filters: [] as [string, unknown][] };
      const done = () => {
        // A read alone looks for a note the notebook holds already.
        if (!write.op) return Promise.resolve({ data: held, error: null });
        writes.push(write);
        return Promise.resolve({ data: null, error: null, ...written });
      };
      const builder: Record<string, unknown> = {
        select: () => builder,
        insert: (values: unknown) => ((write.op = 'insert'), (write.values = values), builder),
        update: (values: unknown) => ((write.op = 'update'), (write.values = values), builder),
        eq: (column: string, value: unknown) => (write.filters.push([column, value]), builder),
        is: (column: string, value: unknown) => (write.filters.push([column, value]), builder),
        ilike: (_column: string, pattern: string) => (searched.push(pattern), builder),
        limit: () => builder,
        maybeSingle: done,
        single: done,
      };
      return builder;
    },
  };
  return {
    context: { ...context, supabase, savesNotes: saves } as unknown as ToolContext,
    writes,
    searched,
  };
}

Deno.test('saves a note from the chat, or asks first when saving is off', async () => {
  const args = { category: 'allergy', text: 'Allergic to kiwi' };
  const on = noteContext(true);
  assertEquals(await runTool('save_note', args, on.context), {
    note: { id: 9, category: 'allergy', text: 'Allergic to kiwi', action: 'saved' },
  });
  assertEquals(on.writes[0].values, {
    category: 'allergy',
    text: 'Allergic to kiwi',
    source: 'chat',
    thread_id: 7,
    asked: false,
    review_on: null,
  });

  const off = noteContext(false);
  assertEquals(await runTool('save_note', args, off.context), {
    note: { id: 9, category: 'allergy', text: 'Allergic to kiwi', action: 'asked' },
  });
  assertEquals((off.writes[0].values as { asked: boolean }).asked, true);
  // A setting that could not be read asks first too.
  const unread = noteContext(undefined);
  await runTool('save_note', args, unread.context);
  assertEquals((unread.writes[0].values as { asked: boolean }).asked, true);
});

Deno.test('saves no note the notebook holds already, in use or asked about', async () => {
  const { context, writes, searched } = noteContext(false, undefined, { id: 4 });
  assertEquals(await runTool('save_note', { category: 'food', text: '100% vegan_ish' }, context), {
    error: 'The notebook holds this already, as #4.',
  });
  assertEquals(searched, ['100\\% vegan\\_ish']);
  assertEquals(writes, []);
});

Deno.test('asks again about a note only on a day ahead, within half a year', async () => {
  const injury = { category: 'injury', text: 'Knee hurts on deep squats' };
  for (const reviewOn of ['2026-10-30', '2027-06-01']) {
    const { context, writes } = noteContext(true);
    assertEquals(await runTool('save_note', { ...injury, reviewOn }, context), {
      error: 'A day to ask again is after today and within 180 days.',
    });
    assertEquals(writes, []);
  }
  const { context, writes } = noteContext(true);
  await runTool('save_note', { ...injury, reviewOn: '2026-11-06' }, context);
  assertEquals((writes[0].values as { review_on: string }).review_on, '2026-11-06');
});

/**
 * The database as the note proposals call it: proposing gives `proposed`, and the proposal kept
 * holds `before` and the change it was given, or `kept` when it merged another in.
 */
function noteProposalContext(
  proposed: { data?: unknown; error?: unknown } = { data: 31 },
  kept?: Record<string, unknown>,
) {
  const before = {
    id: 9,
    category: 'injury',
    text: 'Left knee hurts on squats',
    reviewOn: '2026-11-06',
    archived: false,
  };
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const read: [string, unknown][] = [];
  const builder: Record<string, unknown> = {
    select: () => builder,
    eq: (column: string, value: unknown) => (read.push([column, value]), builder),
    single: () =>
      Promise.resolve({ data: { change: kept ?? calls.at(-1)?.args.change, before }, error: null }),
  };
  const supabase = {
    from: (table: string) => (read.push(['from', table]), builder),
    rpc: (name: string, args: Record<string, unknown>) => {
      calls.push({ name, args });
      return Promise.resolve({ data: null, error: null, ...proposed });
    },
  };
  return { context: { ...context, supabase } as unknown as ToolContext, calls, read };
}

Deno.test(
  'proposes changing a note, with how it was and will be as the database kept it',
  async () => {
    const { context, calls, read } = noteProposalContext();
    assertEquals(
      await runTool(
        'update_note',
        { id: 9, text: 'Left knee is a little sore on deep squats', reviewOn: '2026-11-20' },
        context,
      ),
      {
        proposal: {
          kind: 'note',
          id: 31,
          from: { category: 'injury', text: 'Left knee hurts on squats', reviewOn: '2026-11-06' },
          to: {
            category: 'injury',
            text: 'Left knee is a little sore on deep squats',
            reviewOn: '2026-11-20',
          },
        },
      },
    );
    assertEquals(calls, [
      {
        name: 'propose_coach_change',
        args: {
          thread_id: 7,
          kind: 'note',
          change: {
            id: 9,
            text: 'Left knee is a little sore on deep squats',
            reviewOn: '2026-11-20',
          },
          today: '2026-10-30',
        },
      },
    ]);
    assertEquals(read, [
      ['from', 'coach_proposals'],
      ['id', 31],
    ]);

    // A day given as null clears it; one left out stays.
    const cleared = noteProposalContext();
    const result = await runTool('update_note', { id: 9, reviewOn: null }, cleared.context);
    assertEquals((result as { proposal: { to: unknown } }).proposal.to, {
      category: 'injury',
      text: 'Left knee hurts on squats',
      reviewOn: null,
    });
    assertEquals(cleared.calls[0].args.change, { id: 9, reviewOn: null });
    assertEquals(
      typeof ((await runTool('update_note', { id: 9 }, cleared.context)) as { error: string })
        .error,
      'string',
    );
  },
);

Deno.test(
  'shows the change of a note proposal it replaced, as the database merged it',
  async () => {
    const { context } = noteProposalContext(undefined, {
      id: 9,
      text: 'Knee hurts on deep squats only',
      reviewOn: '2026-11-20',
    });
    const result = await runTool('update_note', { id: 9, reviewOn: '2026-11-20' }, context);
    assertEquals((result as { proposal: { to: unknown } }).proposal.to, {
      category: 'injury',
      text: 'Knee hurts on deep squats only',
      reviewOn: '2026-11-20',
    });
  },
);

Deno.test('proposes archiving a note, with why', async () => {
  const { context, calls } = noteProposalContext();
  assertEquals(
    await runTool('archive_note', { id: 9, reason: 'The knee is fine again' }, context),
    {
      proposal: {
        kind: 'note_archive',
        id: 31,
        category: 'injury',
        text: 'Left knee hurts on squats',
        reason: 'The knee is fine again',
      },
    },
  );
  assertEquals(calls, [
    {
      name: 'propose_coach_change',
      args: {
        thread_id: 7,
        kind: 'note_archive',
        change: { id: 9, reason: 'The knee is fine again' },
        today: '2026-10-30',
      },
    },
  ]);
});

Deno.test('says why a note change is refused', async () => {
  const gone = noteProposalContext({ error: { code: 'P0002' } });
  assertEquals(await runTool('archive_note', { id: 4, reason: 'Healed' }, gone.context), {
    error: 'There is no such note in use; take its id from the snapshot.',
  });

  const busy = noteProposalContext({ error: { code: 'BB038' } });
  assertEquals(await runTool('update_note', { id: 9, text: 'Knee is fine' }, busy.context), {
    error: 'The user has too many changes waiting; ask them to decide those first.',
  });
});

Deno.test('says when the notebook is full', async () => {
  const { context } = noteContext(true, { error: { code: 'BB046' } });
  const result = await runTool('save_note', { category: 'food', text: 'Vegan' }, context);
  assertEquals(
    (result as { error: string }).error.startsWith('The notebook has as many notes in use'),
    true,
  );
});

Deno.test('gives weights in the unit the app shows workouts in, named in the field', async () => {
  const rows: Record<string, Row[]> = {
    day_training: [{ day: '2026-10-29', done: 1, missed: 0, minutes: 50, lifted_kg: 2000 }],
    planned_workouts: [],
    record_history: [
      {
        exercise_id: 'Barbell_Squat',
        kind: 'heaviest',
        achieved_on: '2026-10-29',
        value: 61.23,
        previous: 59,
        weight_kg: 61.23,
        reps: 5,
      },
      { exercise_id: 'Barbell_Squat', kind: 'most_reps', value: 12, previous: 10, weight_kg: null },
    ],
  };
  // Exercises by the ids asked for, without a translation, so by their own names.
  const builder = {
    select: () => builder,
    in: () => builder,
    eq: () => Promise.resolve({ data: [], error: null }),
  };
  const pounds = {
    ...context,
    workoutUnit: 'lb',
    supabase: {
      rpc: (name: string) => Promise.resolve({ data: rows[name] ?? [], error: null }),
      from: () => builder,
    },
  } as unknown as ToolContext;

  const history = await runTool(
    'get_workout_history',
    { from: '2026-10-29', to: '2026-10-29' },
    pounds,
  );
  assertEquals((history as Row[])[0].liftedLb, 4409);
  const records = (await runTool('get_records', {}, pounds)) as Row[];
  assertEquals(
    records.map(({ value, previous, weightLb }) => ({ value, previous, weightLb })),
    [
      { value: 135, previous: 130.1, weightLb: 135 },
      { value: 12, previous: 10, weightLb: null },
    ],
  );
});

Deno.test('sums a week with the workouts planned on each day, and whole calories', async () => {
  const rows: Record<string, unknown[]> = {
    day_nutrition: [
      {
        day: '2026-10-26',
        kcal: 1913.24,
        target_calories: 2300,
        protein_g: 101.26,
        target_protein_g: 140,
      },
      { day: '2026-10-27', kcal: 0, target_calories: 2300, protein_g: 0, target_protein_g: 140 },
    ],
    day_training: [{ day: '2026-10-26', done: 1, missed: 0 }],
    planned_workouts: [
      { day: '2026-10-26', name: 'push', type: 'push', workout_id: 1 },
      { day: '2026-10-26', name: 'core', type: 'core', workout_id: 2 },
    ],
  };
  const week = await runTool('get_week_summary', { week_start: '2026-10-26' }, {
    ...context,
    supabase: {
      rpc: (name: string) => Promise.resolve({ data: rows[name] ?? [], error: null }),
    },
  } as unknown as ToolContext);
  assertEquals(week, [
    {
      day: '2026-10-26',
      kcal: 1913,
      targetKcal: 2300,
      proteinG: 101.3,
      targetProteinG: 140,
      workoutsPlanned: 2,
      workoutsDone: 1,
      workoutsMissed: 0,
    },
    {
      day: '2026-10-27',
      kcal: 0,
      targetKcal: 2300,
      proteinG: 0,
      targetProteinG: 140,
      workoutsPlanned: 0,
      workoutsDone: 0,
      workoutsMissed: 0,
    },
  ]);
});

Deno.test('keeps a day without targets without them, not at 0', async () => {
  const week = await runTool('get_week_summary', { week_start: '2026-10-26' }, {
    ...context,
    supabase: {
      rpc: (name: string) =>
        Promise.resolve({
          data:
            name === 'day_nutrition'
              ? [
                  {
                    day: '2026-10-26',
                    kcal: 0,
                    target_calories: null,
                    protein_g: 0,
                    target_protein_g: null,
                  },
                ]
              : [],
          error: null,
        }),
    },
  } as unknown as ToolContext);
  assertEquals((week as { targetKcal: unknown; targetProteinG: unknown }[])[0], {
    ...(week as object[])[0],
    targetKcal: null,
    targetProteinG: null,
  });
});

Deno.test(
  'names each workout of a day with what became of it, a moved one with its day',
  async () => {
    const rows: Record<string, unknown[]> = {
      planned_workouts: [{ day: '2026-10-26', name: 'Push', type: 'push', workout_id: 1 }],
      day_training: [
        { day: '2026-10-26', done: 0, missed: 0, minutes: 0, lifted_kg: 0 },
        { day: '2026-10-27', done: 1, missed: 0, minutes: 61, lifted_kg: 1120 },
      ],
      training_history: [
        {
          day: '2026-10-27',
          workout_id: 1,
          name: 'Push',
          type: 'push',
          status: 'done',
          planned_for: '2026-10-26',
        },
        {
          day: '2026-10-27',
          workout_id: null,
          name: null,
          type: 'full_body',
          status: 'extra',
          planned_for: null,
        },
      ],
    };
    const history = await runTool('get_workout_history', { from: '2026-10-26', to: '2026-10-27' }, {
      ...context,
      workoutUnit: 'kg',
      supabase: { rpc: (name: string) => Promise.resolve({ data: rows[name] ?? [], error: null }) },
    } as unknown as ToolContext);
    assertEquals(history, [
      { day: '2026-10-26', planned: ['Push'], workouts: [], minutes: 0, liftedKg: 0 },
      {
        day: '2026-10-27',
        planned: [],
        workouts: [
          { name: 'Push', status: 'done', plannedFor: '2026-10-26' },
          { name: 'full body', status: 'extra' },
        ],
        minutes: 61,
        liftedKg: 1120,
      },
    ]);
  },
);

/** Every newer card a build may show (ADR 0211). */
const ALL_CARDS = new Set([
  'weight',
  'new_workout',
  'workout_archive',
  'workout_settings',
  'recipe_change',
  'measurements',
] as const);

Deno.test("offers the newer cards' tools only to builds that show them", async () => {
  const names = (cards?: Set<CardFeature>) => toolDefinitions(cards).map((t) => t.name);
  assertEquals(names().includes('propose_weight_log'), false);
  assertEquals(names().includes('propose_recipe_change'), false);
  assertEquals(names().includes('propose_measurements_log'), false);
  assertEquals(names(ALL_CARDS).slice(-5), [
    'propose_weight_log',
    'propose_measurements_log',
    'propose_new_workout',
    'propose_workout_archive',
    'propose_recipe_change',
  ]);
  // One tool of a name, with the workout's settings only for a build that shows them.
  const change = (cards?: Set<'workout_settings'>) =>
    toolDefinitions(cards).filter((t) => t.name === 'propose_workout_change');
  assertEquals(change().length, 1);
  assertEquals(JSON.stringify(change().at(0)?.parameters).includes('"adjust"'), false);
  assertEquals(change(new Set(['workout_settings'])).length, 1);
  assertEquals(
    JSON.stringify(change(new Set(['workout_settings'])).at(0)?.parameters).includes('"adjust"'),
    true,
  );
  // A call to one not offered is refused before it runs.
  const { context, calls } = planContext();
  assertEquals(await runTool('propose_weight_log', { weight: 80, unit: 'kg' }, context), {
    error: 'There is no tool propose_weight_log.',
  });
  assertEquals(calls, []);
});

Deno.test("proposes a workout's name, days and an exercise it keeps, as data", async () => {
  const { context, calls } = planContext({ propose_coach_workouts: { data: 42 } });
  const result = await runTool(
    'propose_workout_change',
    {
      workouts: [
        {
          workoutId: 3,
          name: 'Legs B',
          weekdays: [3, 6],
          adjust: [
            {
              exerciseId: 'Barbell_Squat',
              sets: 5,
              restSeconds: 150,
              setTargets: [{ weight: 225, reps: 5 }],
            },
          ],
        },
      ],
    },
    { ...context, cards: ALL_CARDS, workoutUnit: 'lb' },
  );
  assertEquals(calls, [
    {
      name: 'propose_coach_workouts',
      args: {
        thread_id: 7,
        edits: [
          {
            workoutId: 3,
            swaps: [],
            remove: [],
            add: [],
            name: 'Legs B',
            weekdays: [3, 6],
            adjust: [
              {
                exerciseId: 'Barbell_Squat',
                sets: 5,
                restSeconds: 150,
                setTargets: [{ weightKg: 102.06, reps: 5 }],
              },
            ],
          },
        ],
        today: '2026-10-30',
      },
    },
  ]);
  assertEquals(result, {
    proposal: {
      kind: 'workouts',
      id: 42,
      workouts: [
        {
          workout: { name: 'Legs', type: null },
          weekdays: [1, 4],
          rename: 'Legs B',
          toWeekdays: [3, 6],
          adjusted: [
            {
              name: 'Back squat',
              sets: { from: 4, to: 5 },
              restSeconds: { from: 120, to: 150 },
              setTargets: [{ weightKg: 102.06, reps: 5, seconds: null }],
            },
          ],
          swaps: [],
          removed: [],
          added: [],
        },
      ],
    },
  });
});

/** A database with the library's exercises, the user's last weight, and what `rpc` answers. */
function newCardsContext(answer: { data?: unknown; error?: unknown }) {
  const calls: { name: string; args: unknown }[] = [];
  const rows: Record<string, Row[]> = {
    exercises: [
      {
        id: 'Barbell_Squat',
        name: 'Back squat',
        metrics: ['weight', 'reps'],
        exercise_translations: [],
      },
      {
        id: 'Rowing_Stationary',
        name: 'Rowing',
        metrics: ['distance', 'duration'],
        exercise_translations: [],
      },
    ],
    weight_entries: [{ weight_kg: 83.1, measured_on: '2026-10-29' }],
    workouts: [LEGS],
  };
  const query = (table: string) => {
    const builder: Record<string, unknown> = {
      select: () => builder,
      eq: () => builder,
      in: () => builder,
      lt: () => builder,
      order: () => builder,
      limit: () => builder,
      maybeSingle: () => Promise.resolve({ data: rows[table]?.[0] ?? null, error: null }),
      then: (resolve: (value: unknown) => void) =>
        resolve({ data: rows[table] ?? [], error: null }),
    };
    return builder;
  };
  const supabase = {
    from: query,
    rpc: (name: string, args: unknown) => {
      calls.push({ name, args });
      return Promise.resolve({ data: null, error: null, ...answer });
    },
  };
  return {
    context: { ...context, supabase, cards: ALL_CARDS } as unknown as ToolContext,
    calls,
  };
}

Deno.test("proposes the user's weight in kg, with the last one", async () => {
  const { context, calls } = newCardsContext({ data: 51 });
  const result = await runTool('propose_weight_log', { weight: 180, unit: 'lb' }, context);
  assertEquals(calls, [
    {
      name: 'propose_coach_change',
      args: { thread_id: 7, kind: 'weight', change: { weightKg: 81.6 }, today: '2026-10-30' },
    },
  ]);
  assertEquals(result, {
    proposal: {
      kind: 'weight',
      id: 51,
      weightKg: 81.6,
      day: '2026-10-30',
      last: { weightKg: 83.1, day: '2026-10-29' },
    },
  });
});

Deno.test('proposes a new workout, with no rest for a distance where none is given', async () => {
  const { context, calls } = newCardsContext({ data: 52 });
  const result = await runTool(
    'propose_new_workout',
    {
      name: 'Legs and row',
      weekdays: [2],
      exercises: [
        { exerciseId: 'Barbell_Squat', sets: 4, target: { reps: { min: 6, max: 8 } } },
        { exerciseId: 'Rowing_Stationary', sets: 1, target: { meters: 2000 } },
      ],
    },
    context,
  );
  const exercises = [
    { exerciseId: 'Barbell_Squat', sets: 4, target: { reps: { min: 6, max: 8 } }, restSeconds: 90 },
    { exerciseId: 'Rowing_Stationary', sets: 1, target: { meters: 2000 }, restSeconds: 0 },
  ];
  assertEquals(calls, [
    {
      name: 'propose_coach_change',
      args: {
        thread_id: 7,
        kind: 'new_workout',
        change: { name: 'Legs and row', weekdays: [2], exercises },
        today: '2026-10-30',
      },
    },
  ]);
  assertEquals(result, {
    proposal: {
      kind: 'new_workout',
      id: 52,
      name: 'Legs and row',
      weekdays: [2],
      exercises: [
        { name: 'Back squat', sets: 4, target: { reps: { min: 6, max: 8 } }, restSeconds: 90 },
        { name: 'Rowing', sets: 1, target: { meters: 2000 }, restSeconds: 0 },
      ],
    },
  });
});

Deno.test('proposes archiving a workout, and says it comes with premium', async () => {
  const { context, calls } = newCardsContext({ data: 53 });
  assertEquals(await runTool('propose_workout_archive', { workoutId: 3 }, context), {
    proposal: { kind: 'workout_archive', id: 53, workout: { name: 'Legs', type: null } },
  });
  assertEquals(calls, [
    {
      name: 'propose_coach_change',
      args: {
        thread_id: 7,
        kind: 'workout_archive',
        change: { workoutId: 3 },
        today: '2026-10-30',
      },
    },
  ]);
  const free = newCardsContext({ error: { code: 'BB054' } });
  assertEquals(await runTool('propose_workout_archive', { workoutId: 3 }, free.context), {
    error: 'Archiving workouts comes with premium.',
  });
});

Deno.test("reads the workouts' heart rate and its zones, by the user's highest", async () => {
  const builder = {
    select: () => builder,
    gte: () => builder,
    lte: () => builder,
    order: () => builder,
    then: (resolve: (value: unknown) => void) =>
      resolve({
        data: [
          {
            name: 'Legs',
            type: null,
            started_on: '2026-10-29',
            started_at: '2026-10-29T18:00:00Z',
            finished_at: '2026-10-29T18:45:00Z',
            heart_rate_avg: 131.4,
            heart_rate_max: 171,
            // 1 minute at 150, half a minute at 175, and 10 seconds unmeasured.
            heart_rate_samples: [150, 150, 150, 150, 150, 150, 175, 175, 175, null],
          },
          {
            name: null,
            type: 'push',
            started_on: '2026-10-30',
            started_at: '2026-10-30T07:00:00Z',
            // 30 minutes and 20 seconds, up to 31 as get_workout_history counts them.
            finished_at: '2026-10-30T07:30:20Z',
            heart_rate_avg: null,
            heart_rate_max: null,
            heart_rate_samples: null,
          },
        ],
        error: null,
      }),
  };
  const supabase = {
    from: () => builder,
    rpc: () => Promise.resolve({ data: [{ bpm: 190, measured: false }], error: null }),
  };
  const result = (await runTool(
    'get_workout_heart_rate',
    { from: '2026-10-29', to: '2026-10-30' },
    { ...context, supabase } as unknown as ToolContext,
  )) as { maxHeartRate: unknown; workouts: Record<string, unknown>[] };
  assertEquals(result.maxHeartRate, { bpm: 190, measured: false });
  assertEquals(result.workouts[0]?.heartRate, {
    average: 131,
    highest: 171,
    zones: [
      { zone: 5, fromBpm: 171, toBpm: null, minutes: 0.5 },
      { zone: 4, fromBpm: 152, toBpm: 170, minutes: 0 },
      { zone: 3, fromBpm: 133, toBpm: 151, minutes: 1 },
      { zone: 2, fromBpm: 114, toBpm: 132, minutes: 0 },
      { zone: 1, fromBpm: 95, toBpm: 113, minutes: 0 },
    ],
  });
  assertEquals(result.workouts[1], {
    day: '2026-10-30',
    name: 'push',
    startedAt: '2026-10-30T07:00:00Z',
    minutes: 31,
    heartRate: null,
  });
});

Deno.test('shows on the card the rest a superset shares, for each of its exercises', async () => {
  const superset = {
    ...LEGS,
    workout_exercises: LEGS.workout_exercises.map((e) => ({ ...e, superset: 1 })),
  };
  const { context } = planContext({ propose_coach_workouts: { data: 43 } }, superset);
  const result = (await runTool(
    'propose_workout_change',
    { workouts: [{ workoutId: 3, adjust: [{ exerciseId: 'Barbell_Squat', restSeconds: 90 }] }] },
    { ...context, cards: ALL_CARDS },
  )) as { proposal: { workouts: { adjusted: unknown }[] } };
  assertEquals(result.proposal.workouts[0]?.adjusted, [
    { name: 'Back squat', restSeconds: { from: 120, to: 90 } },
    { name: 'Plank', restSeconds: { from: 60, to: 90 } },
  ]);
});

/** A context in which the user has OAT_BOWL, search_foods finds `found`, and proposing gives 41. */
function recipeContext(found: Food[] = []) {
  const { supabase, asked } = recipeClient();
  const rpc = supabase.rpc;
  supabase.rpc = (name: string, args: unknown) =>
    name === 'search_foods' ? Promise.resolve({ data: found, error: null }) : rpc(name, args);
  return { context: { ...context, supabase, cards: ALL_CARDS } as unknown as ToolContext, asked };
}

Deno.test('proposes a change to a recipe, its card showing what it was', async () => {
  const { context, asked } = recipeContext();
  const result = await runTool(
    'propose_recipe_change',
    { recipe: 'recipe:12', servings: 3 },
    context,
  );
  assertEquals(asked.at(-1), [
    'rpc',
    'propose_coach_change',
    {
      thread_id: 7,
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
      today: '2026-10-30',
    },
  ]);
  assertEquals(result, {
    proposal: {
      kind: 'recipe_change',
      id: 41,
      name: 'Oat bowl',
      servings: 3,
      servingUnit: 'bowl',
      was: { servings: 2 },
      ingredients: [
        { name: 'Oat flakes', grams: 100, kcal: 348, portion: { unit: 'bowl', count: 2 } },
        { name: 'Apple mash', grams: 150, kcal: 90 },
      ],
      removed: [],
      serving: { grams: 83.3, kcal: 146, proteinG: 4.6, carbsG: 24.7, fatG: 2.3 },
    },
  });
});

Deno.test('shows an ingredient changed, added and left out on the card', async () => {
  const { context } = recipeContext([
    food({ food_id: 'C133000', name: 'Oat flakes' }, 348),
    food({ food_id: 'F120100', name: 'Banana' }, 90),
  ]);
  const result = (await runTool(
    'propose_recipe_change',
    {
      recipe: 'recipe:12',
      ingredients: [
        { name: 'Oat flakes', grams: 80 },
        { name: 'Banana', grams: 120 },
      ],
    },
    context,
  )) as { proposal: { was: unknown; ingredients: unknown; removed: unknown } };
  assertEquals(result.proposal.was, {});
  assertEquals(result.proposal.ingredients, [
    { name: 'Oat flakes', grams: 80, kcal: 278.4, wasGrams: 100 },
    { name: 'Banana', grams: 120, kcal: 108, added: true },
  ]);
  assertEquals(result.proposal.removed, ['Apple mash']);
});

Deno.test(
  "proposes no change to a recipe that is not the user's, nor one not asked for",
  async () => {
    const { context } = recipeContext();
    const none = { ...context, supabase: recipeClient(null).supabase } as unknown as ToolContext;
    assertEquals(
      await runTool('propose_recipe_change', { recipe: 'recipe:13', servings: 1 }, none),
      {
        error: "There is no such recipe of the user's; take its ref from search_foods.",
      },
    );
    const unasked = await runTool(
      'propose_recipe_change',
      { recipe: 'recipe:12', servings: 1 },
      { ...context, hasText: false },
    );
    assertEquals(typeof (unasked as { error: string }).error, 'string');
  },
);

Deno.test('keeps an ingredient a recipe has by its name, though no search finds it', async () => {
  // The own food "Apple mash" was deleted since: search_foods finds nothing.
  const { context, asked } = recipeContext([]);
  const result = (await runTool(
    'propose_recipe_change',
    {
      recipe: 'recipe:12',
      ingredients: [
        { name: 'Oat flakes', portions: 1 },
        { name: 'Apple mash', grams: 120 },
      ],
    },
    context,
  )) as { proposal: { ingredients: unknown } };
  assertEquals(
    (asked.at(-1) as [string, string, { change: { ingredients: unknown } }])[2].change.ingredients,
    [
      { foodId: 'C133000', grams: 50, portionUnit: 'bowl', portionCount: 1 },
      { customFoodId: 9, grams: 120 },
    ],
  );
  assertEquals(result.proposal.ingredients, [
    {
      name: 'Oat flakes',
      grams: 50,
      kcal: 174,
      portion: { unit: 'bowl', count: 1 },
      wasGrams: 100,
    },
    { name: 'Apple mash', grams: 120, kcal: 72, wasGrams: 150 },
  ]);
});

/**
 * A database with the user's measurements before today, their unit of height, and what each rpc
 * answers, by its name.
 */
function measurementsContext(rpcs: Record<string, { data?: unknown; error?: unknown }>) {
  const calls: { name: string; args: unknown }[] = [];
  const rows: Record<string, Row[]> = {
    body_measurements: [
      { kind: 'waist', value: 83, measured_on: '2026-10-28' },
      { kind: 'waist', value: 84, measured_on: '2026-10-14' },
      { kind: 'neck', value: 38, measured_on: '2026-10-14' },
    ],
    profiles: [{ height_unit: 'ft' }],
  };
  const query = (table: string) => {
    const builder: Record<string, unknown> = {
      select: () => builder,
      eq: () => builder,
      neq: () => builder,
      in: () => builder,
      lt: () => builder,
      gte: () => builder,
      lte: () => builder,
      order: () => builder,
      maybeSingle: () => Promise.resolve({ data: rows[table]?.[0] ?? null, error: null }),
      then: (resolve: (value: unknown) => void) =>
        resolve({ data: rows[table] ?? [], error: null }),
    };
    return builder;
  };
  const supabase = {
    from: query,
    rpc: (name: string, args: unknown) => {
      calls.push({ name, args });
      const answer = { data: null, error: null, ...rpcs[name] };
      const call = Object.assign(Promise.resolve(answer), {
        order: (column: string, options: unknown) => {
          calls.push({ name: 'order', args: [column, options] });
          return call;
        },
        limit: () => call,
        maybeSingle: () =>
          Promise.resolve({
            ...answer,
            data: Array.isArray(answer.data) ? (answer.data[0] ?? null) : answer.data,
          }),
      });
      return call;
    },
  };
  return {
    context: { ...context, supabase, cards: ALL_CARDS } as unknown as ToolContext,
    calls,
  };
}

Deno.test("reads the user's measurements in their unit, and body fat as worked out", async () => {
  const { context, calls } = measurementsContext({
    body_fat_days: { data: [{ day: '2026-10-28', value: 15.6, estimated: true }] },
  });
  assertEquals(
    await runTool('get_body_measurements', { from: '2026-10-01', to: '2026-10-30' }, context),
    {
      // Oldest first, though read newest first.
      measurements: [
        { day: '2026-10-14', waistIn: 33.1, neckIn: 15 },
        { day: '2026-10-28', waistIn: 32.7 },
      ],
      bodyFat: [{ day: '2026-10-28', percent: 15.6, estimated: true }],
    },
  );
  assertEquals(calls, [
    { name: 'body_fat_days', args: { from_day: '2026-10-01', to_day: '2026-10-30' } },
  ]);
  const tooLong = await runTool(
    'get_body_measurements',
    { from: '2025-01-01', to: '2026-10-30' },
    context,
  );
  assertEquals(typeof (tooLong as { error: string }).error, 'string');
});

Deno.test(
  'proposes today’s measurements in cm, each with the last, and body fat as estimated',
  async () => {
    const { context, calls } = measurementsContext({
      propose_coach_change: { data: 61 },
      body_fat_preview: { data: [{ value: 13.9, estimated: true }] },
      body_fat_days: { data: [{ day: '2026-10-28', value: 15.3, estimated: true }] },
    });
    const result = await runTool(
      'propose_measurements_log',
      { unit: 'cm', waist: 82, upperArm: 37 },
      context,
    );
    assertEquals(calls, [
      {
        name: 'propose_coach_change',
        args: {
          thread_id: 7,
          kind: 'measurements',
          change: { values: { waist: 82, upper_arm: 37 } },
          today: '2026-10-30',
        },
      },
      {
        name: 'body_fat_preview',
        args: { day: '2026-10-30', lengths: { waist: 82, upper_arm: 37 } },
      },
      { name: 'body_fat_days', args: { from_day: '1900-01-01', to_day: '2026-10-29' } },
      // The latest day before today only.
      { name: 'order', args: ['day', { ascending: false }] },
    ]);
    assertEquals(result, {
      proposal: {
        kind: 'measurements',
        id: 61,
        day: '2026-10-30',
        values: [
          { kind: 'waist', value: 82, last: { value: 83, day: '2026-10-28' } },
          { kind: 'upper_arm', value: 37, last: null },
        ],
        bodyFat: { value: 13.9, last: 15.3 },
      },
    });
  },
);

Deno.test('proposes body fat as measured, without an estimate', async () => {
  const { context, calls } = measurementsContext({ propose_coach_change: { data: 62 } });
  const result = await runTool(
    'propose_measurements_log',
    { unit: 'cm', bodyFatPercent: 17 },
    context,
  );
  assertEquals(
    calls.map((call) => call.name),
    ['propose_coach_change', 'body_fat_days', 'order'],
  );
  assertEquals((result as { proposal: { bodyFat: unknown } }).proposal.bodyFat, null);
});

Deno.test('leaves out a day a read cut, and says so', async () => {
  const { context } = measurementsContext({ body_fat_days: { data: [] } });
  // Seven a day, newest first, for more days than one read gives whole.
  const rows = Array.from({ length: READ_ROW_LIMIT }, (_, i) => ({
    kind: 'waist',
    value: 80,
    measured_on: addDays('2026-10-30', -Math.floor(i / 7)),
  }));
  (context.supabase as unknown as { from: unknown }).from = () => {
    const builder: Record<string, unknown> = {
      select: () => builder,
      neq: () => builder,
      gte: () => builder,
      lte: () => builder,
      order: () => builder,
      maybeSingle: () => Promise.resolve({ data: { height_unit: 'cm' }, error: null }),
      then: (resolve: (value: unknown) => void) => resolve({ data: rows, error: null }),
    };
    return builder;
  };
  const result = (await runTool(
    'get_body_measurements',
    { from: '2025-11-01', to: '2026-10-30' },
    context,
  )) as { note: string; measurements: { day: string }[] };
  const cut = rows.at(-1)!.measured_on;
  assertEquals(
    result.measurements.some((day) => day.day === cut),
    false,
  );
  assertEquals(result.measurements.at(0)?.day, addDays(cut, 1));
  assertEquals(result.note.includes(cut), true);
});

Deno.test(
  'says why measurements could not be proposed, and makes the card without what failed to read',
  async () => {
    const refused = measurementsContext({
      propose_coach_change: { error: { code: '23514', message: 'check' } },
    });
    assertEquals(
      await runTool('propose_measurements_log', { unit: 'cm', waist: 400 }, refused.context),
      { error: 'A length is 10 to 250 cm (4 to 98 in), and body fat 2 to 75 %.' },
    );

    const { context: failing } = measurementsContext({
      propose_coach_change: { data: 63 },
      body_fat_preview: { error: { code: '08006', message: 'down' } },
      body_fat_days: { error: { code: '08006', message: 'down' } },
    });
    (failing.supabase as unknown as { from: unknown }).from = () => {
      const builder: Record<string, unknown> = {
        select: () => builder,
        in: () => builder,
        lt: () => builder,
        order: () => builder,
        then: (resolve: (value: unknown) => void) =>
          resolve({ data: null, error: { code: '08006', message: 'down' } }),
      };
      return builder;
    };
    const result = await runTool('propose_measurements_log', { unit: 'in', waist: 32.5 }, failing);
    assertEquals(result, {
      proposal: {
        kind: 'measurements',
        id: 63,
        day: '2026-10-30',
        values: [{ kind: 'waist', value: 82.6, last: null }],
        bodyFat: null,
      },
    });
  },
);

Deno.test(
  'reads measurements in cm without a profile, and refuses a range the wrong way round',
  async () => {
    const { context } = measurementsContext({ body_fat_days: { data: [] } });
    (context.supabase as unknown as { from: unknown }).from = (table: string) => {
      const builder: Record<string, unknown> = {
        select: () => builder,
        neq: () => builder,
        gte: () => builder,
        lte: () => builder,
        order: () => builder,
        maybeSingle: () => Promise.resolve({ data: null, error: null }),
        then: (resolve: (value: unknown) => void) =>
          resolve({
            data:
              table === 'body_measurements'
                ? [{ kind: 'upper_arm', value: 36.5, measured_on: '2026-10-28' }]
                : [],
            error: null,
          }),
      };
      return builder;
    };
    assertEquals(
      await runTool('get_body_measurements', { from: '2026-10-01', to: '2026-10-30' }, context),
      { measurements: [{ day: '2026-10-28', upperArmCm: 36.5 }], bodyFat: [] },
    );
    const backwards = await runTool(
      'get_body_measurements',
      { from: '2026-10-30', to: '2026-10-01' },
      context,
    );
    assertEquals(typeof (backwards as { error: string }).error, 'string');
  },
);

Deno.test('proposes an estimate without a body fat before it', async () => {
  const { context } = measurementsContext({
    propose_coach_change: { data: 64 },
    body_fat_preview: { data: [{ value: 14.1, estimated: true }] },
    body_fat_days: { data: [] },
  });
  const result = await runTool('propose_measurements_log', { unit: 'cm', neck: 38 }, context);
  assertEquals((result as { proposal: { bodyFat: unknown } }).proposal.bodyFat, {
    value: 14.1,
    last: null,
  });
});

import { assertEquals, assertStringIncludes } from '@std/assert';

import type { Client } from '../_shared/supabase.ts';
import type { Claims } from '../_shared/app_user.ts';
import { failure, handleMcpRequest, NO_PREMIUM } from './handler.ts';
import { INSTRUCTIONS } from './instructions.ts';

const ASSISTANT: Claims = {
  sub: 'c3f20e39-d6fc-408c-b1f8-536215eea3bb',
  role: 'assistant',
  client_id: 'a-client',
  user_metadata: { locale: 'de' },
};

/**
 * A database with the user's premium, or one failing to say it, and what each call asked, kept in
 * `asked`.
 */
function database(premium: boolean | 'fails') {
  const asked: unknown[] = [];
  const supabase = {
    rpc: (name: string, args?: unknown) => {
      asked.push(['rpc', name, args]);
      if (name === 'has_premium' && premium === 'fails') {
        return Promise.resolve({ data: null, error: { code: '08006', message: 'down' } });
      }
      const data = name === 'has_premium' ? premium : [];
      return Promise.resolve({ data, error: null });
    },
    from: (table: string) => ({
      select: () => ({
        maybeSingle: () => {
          asked.push(['from', table]);
          return Promise.resolve({ data: { weight_unit: 'lb' }, error: null });
        },
      }),
    }),
  } as unknown as Client;
  return { supabase, asked };
}

/** A JSON-RPC request as an assistant sends it, without a session, as the server keeps none. */
const rpc = (method: string, params: unknown = {}) =>
  new Request('http://localhost/functions/v1/mcp', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      'mcp-protocol-version': '2025-06-18',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });

/** The JSON-RPC result of a response, as JSON or as the one event of a stream. */
async function resultOf(response: Response) {
  const body = await response.text();
  const json = body.startsWith('{')
    ? body
    : body
        .split('\n')
        .find((l) => l.startsWith('data: '))!
        .slice(6);
  return JSON.parse(json).result;
}

Deno.test("refuses the app's own token", async () => {
  const { supabase, asked } = database(true);
  const response = await handleMcpRequest(rpc('tools/list'), {
    supabase,
    claims: { ...ASSISTANT, role: 'authenticated', client_id: undefined },
  });
  assertEquals(response.status, 403);
  assertEquals(asked, []);
});

Deno.test("lists Bite's read tools, then the writes, without reading the database", async () => {
  const { supabase, asked } = database(true);
  const { tools } = await resultOf(
    await handleMcpRequest(rpc('tools/list'), { supabase, claims: ASSISTANT }),
  );
  const annotated = (tool: {
    name: string;
    annotations: { readOnlyHint: boolean; destructiveHint: boolean };
  }) => [tool.name, tool.annotations.readOnlyHint, tool.annotations.destructiveHint];
  assertEquals(tools.map(annotated), [
    ['get_workout_history', true, false],
    ['get_workout_heart_rate', true, false],
    ['get_meal_log', true, false],
    ['get_week_summary', true, false],
    ['get_records', true, false],
    ['search_foods', true, false],
    ['search_exercises', true, false],
    ['get_workouts', true, false],
    ['get_weight', true, false],
    ['get_body_measurements', true, false],
    ['get_targets', true, false],
    ['get_recipe', true, false],
    ['log_meal', false, false],
    ['update_meal_entry', false, true],
    ['delete_meal_entry', false, true],
    ['create_workout', false, false],
    ['change_workout', false, true],
    ['archive_workout', false, true],
    ['set_targets', false, false],
    ['add_alternative', false, false],
    ['switch_alternative', false, false],
    ['save_recipe', false, false],
    ['change_recipe', false, true],
    ['change_favourites', false, true],
    ['log_weight', false, false],
    ['log_body_measurements', false, false],
  ]);
  assertEquals(asked, []);
});

Deno.test('gives every tool a title, as the directories ask', async () => {
  const { supabase } = database(true);
  const { tools } = await resultOf(
    await handleMcpRequest(rpc('tools/list'), { supabase, claims: ASSISTANT }),
  );
  const titled = (tool: { name: string; title?: string; annotations: { title?: string } }) => [
    tool.name,
    Boolean(tool.title) && tool.title === tool.annotations.title,
  ];
  assertEquals(
    tools.map(titled).filter(([, has]: [string, boolean]) => !has),
    [],
  );
  assertEquals(new Set(tools.map((tool: { title: string }) => tool.title)).size, tools.length);
});

Deno.test('a tool says premium has ended, and reads nothing else', async () => {
  const { supabase, asked } = database(false);
  const result = await resultOf(
    await handleMcpRequest(rpc('tools/call', { name: 'get_records', arguments: {} }), {
      supabase,
      claims: ASSISTANT,
    }),
  );
  assertEquals(result.isError, true);
  assertStringIncludes(result.content[0].text, NO_PREMIUM);
  assertEquals(JSON.parse(result.content[0].text).reason, 'no_premium');
  assertEquals(asked, [['rpc', 'has_premium', undefined]]);
});

Deno.test("a tool runs with premium, in the user's language and unit", async () => {
  const { supabase, asked } = database(true);
  const result = await resultOf(
    await handleMcpRequest(
      rpc('tools/call', { name: 'search_foods', arguments: { query: 'oat' } }),
      {
        supabase,
        claims: ASSISTANT,
        today: '2026-12-08',
      },
    ),
  );
  assertEquals(result.isError, undefined);
  assertEquals(JSON.parse(result.content[0].text), []);
  assertEquals(asked.slice(0, 2), [
    ['rpc', 'has_premium', undefined],
    ['from', 'profiles'],
  ]);
  // The foods are searched in the language the user chose in the app.
  assertEquals(asked.slice(2), [
    ['rpc', 'search_foods', { language: 'de', query: 'oat' }],
    ['rpc', 'list_favourite_foods', { language: 'de' }],
  ]);
});

Deno.test(
  'a tool says it could not read when premium cannot be checked, and reads nothing else',
  async () => {
    const { supabase, asked } = database('fails');
    const result = await resultOf(
      await handleMcpRequest(rpc('tools/call', { name: 'get_records', arguments: {} }), {
        supabase,
        claims: ASSISTANT,
      }),
    );
    assertEquals(result.isError, true);
    assertEquals(JSON.parse(result.content[0].text).reason, 'unavailable');
    assertEquals(asked, [['rpc', 'has_premium', undefined]]);
  },
);

Deno.test('names foods in English for an account made without a locale', async () => {
  const { supabase, asked } = database(true);
  // The answer is read, as the tool runs while it is sent.
  await resultOf(
    await handleMcpRequest(
      rpc('tools/call', { name: 'search_foods', arguments: { query: 'oat' } }),
      { supabase, claims: { ...ASSISTANT, user_metadata: {} } },
    ),
  );
  assertEquals(asked.slice(2), [
    ['rpc', 'search_foods', { language: 'en', query: 'oat' }],
    ['rpc', 'list_favourite_foods', { language: 'en' }],
  ]);
});

Deno.test("every tool takes the language spoken and the user's date", async () => {
  const { supabase } = database(true);
  const { tools } = await resultOf(
    await handleMcpRequest(rpc('tools/list'), { supabase, claims: ASSISTANT }),
  );
  for (const tool of tools) {
    assertEquals(tool.inputSchema.properties.language.enum, ['en', 'de', 'tr']);
    assertEquals(tool.inputSchema.properties.today.type, 'string');
  }
});

Deno.test("searches in the language the assistant speaks, over the account's", async () => {
  const { supabase, asked } = database(true);
  await resultOf(
    await handleMcpRequest(
      rpc('tools/call', { name: 'search_foods', arguments: { query: 'Hafer', language: 'tr' } }),
      { supabase, claims: ASSISTANT },
    ),
  );
  assertEquals(asked.slice(2), [
    ['rpc', 'search_foods', { language: 'tr', query: 'Hafer' }],
    ['rpc', 'list_favourite_foods', { language: 'tr' }],
  ]);
});

Deno.test("tells missed workouts by the user's date, when the assistant gives it", async () => {
  const { supabase, asked } = database(true);
  const range = { from_day: '2026-12-01', to_day: '2026-12-07', today: '2026-12-07' };
  await resultOf(
    await handleMcpRequest(
      rpc('tools/call', {
        name: 'get_workout_history',
        arguments: { from: '2026-12-01', to: '2026-12-07', today: '2026-12-07' },
      }),
      { supabase, claims: ASSISTANT, today: '2026-12-08' },
    ),
  );
  assertEquals(asked.slice(2), [
    ['rpc', 'planned_workouts', range],
    ['rpc', 'day_training', range],
    ['rpc', 'training_history', range],
  ]);
});

Deno.test("keeps a tool's own checks of its arguments", async () => {
  const { supabase } = database(true);
  const result = await resultOf(
    await handleMcpRequest(
      rpc('tools/call', {
        name: 'get_workout_history',
        arguments: { from: '2026-10-01', to: '2026-12-07' },
      }),
      { supabase, claims: ASSISTANT },
    ),
  );
  assertEquals(result.isError, true);
});

Deno.test("says why a tool failed, without the database's message", () => {
  assertEquals(
    failure({ code: '42501', message: 'permission denied for function metric_target_kind' }).reason,
    'not_allowed',
  );
  assertEquals(failure({ code: '08006', message: 'down' }).reason, 'unavailable');
  assertEquals(failure(new Error('timeout')).reason, 'unavailable');
  assertEquals(
    JSON.stringify(failure({ code: '42501', message: 'secret' })).includes('secret'),
    false,
  );
});

Deno.test('tells the assistant how the plan and its days work when it connects', async () => {
  const { supabase, asked } = database(true);
  const result = await resultOf(
    await handleMcpRequest(
      rpc('initialize', {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'test', version: '1' },
      }),
      { supabase, claims: ASSISTANT },
    ),
  );
  assertEquals(result.instructions, INSTRUCTIONS);
  assertStringIncludes(result.instructions, 'A workout is due on its planned day');
  assertEquals(asked, []);
});

Deno.test(
  "refuses a today more than a day from the server's, before reading anything",
  async () => {
    const { supabase, asked } = database(true);
    const result = await resultOf(
      await handleMcpRequest(
        rpc('tools/call', { name: 'delete_meal_entry', arguments: { id: 4, today: '2020-01-01' } }),
        { supabase, claims: ASSISTANT, today: '2026-12-08' },
      ),
    );
    assertEquals(result.isError, true);
    assertEquals(JSON.parse(result.content[0].text), {
      error: "Give the user's own date as today.",
    });
    assertEquals(asked, []);
  },
);

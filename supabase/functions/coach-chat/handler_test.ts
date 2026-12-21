import { assertEquals } from '@std/assert';

import { toBase64 } from '../_shared/base64_bytes.ts';
import { MEDIA_BUCKET } from '../_shared/coach/media.ts';
import { FAKE_USAGE, FakeModel, STALLS } from '../_shared/llm/fake.ts';
import { ModelError, type ModelRequest, type StreamEvent } from '../_shared/llm/mod.ts';
import type { ChatContext, ChatEvent } from './handler.ts';
import { content, ending, handleChatRequest } from './handler.ts';
import {
  CALL_AS_TEXT,
  CARD_MISSING,
  CARD_NOT_MADE,
  NO_LOOKUPS_LEFT,
  NO_LOOKUPS_NOR_CARDS,
  NOTE_ASKED,
  SAID_ALREADY,
} from './prompt.ts';
import { EOI, EXIF, FRAME, JFIF, jpeg, PLAIN_JPEG, SCAN, SOI } from './test-photos.ts';
import { m4a } from './test-voice.ts';

type Row = Record<string, unknown>;

/** How the database and storage fail, beyond what they refuse anyway. */
type Failures = {
  /** A thread deleted while Bite answered, whose messages the foreign key then refuses. */
  deletedThread?: number;
  /** The uploads, counted from 0, that storage fails. */
  failingUploads?: number[];
  /** A new thread refused, as for a user who withdrew the AI consent since access was read. */
  threadRefused?: boolean;
  /** The names of messages a thread holds already, which a question saved with one is refused. */
  takenKeys?: string[];
};

/**
 * A database for the chat: tables with their rows, functions with what they return, or a
 * function giving it, and what is inserted, updated and deleted, which the service role writes. Every
 * query resolves with all of a table's rows. Like the real ones, it keeps the threads there are,
 * refuses messages of a thread that is not or is gone and more parts than a message may hold, and
 * its storage has the `coach-media` bucket alone, which takes new JPEG and MP4 files of at most
 * 1.5 MB, and keeps what is in it.
 */
function database(
  rpc: Record<string, unknown> = {},
  tables: Record<string, Row[]> = {},
  { deletedThread, failingUploads = [], threadRefused, takenKeys = [] }: Failures = {},
) {
  const inserted: { table: string; rows: Row[] }[] = [];
  const updated: { table: string; values: Row }[] = [];
  const deleted: string[] = [];
  const objects = new Map<string, Uint8Array>();
  const removed: string[] = [];
  let uploads = 0;
  let nextId = 100;
  const threads = new Set((tables.coach_threads ?? []).map((row) => row.id as number));
  const refused = (code: string, message: string) => ({ data: null, error: { code, message } });
  // The threads there now: those given, with their rows, and those started since.
  const liveThreads = () =>
    [...threads].map((id) => (tables.coach_threads ?? []).find((row) => row.id === id) ?? { id });

  const query = (table: string, rows?: Row[]) => {
    const result = () => {
      const data = rows ?? (table === 'coach_threads' ? liveThreads() : (tables[table] ?? []));
      return { data, error: null };
    };
    const builder: Record<string, unknown> = {
      then: (resolve: (value: unknown) => void) => resolve(result()),
      maybeSingle: () => Promise.resolve({ data: result().data[0] ?? null, error: null }),
      single: () => Promise.resolve({ data: result().data[0], error: null }),
    };
    for (const method of ['select', 'eq', 'is', 'in', 'ilike', 'gte', 'lte', 'order', 'limit']) {
      builder[method] = () => builder;
    }
    return builder;
  };
  const client = {
    from: (table: string) => ({
      ...query(table),
      insert: (rows: Row | Row[]) => {
        const given = Array.isArray(rows) ? rows : [rows];
        if (table === 'coach_threads' && threadRefused) {
          const error = refused('BB061', 'The user has not consented to the AI features');
          const builder = { select: () => builder, single: () => Promise.resolve(error) };
          return builder;
        }
        if (table === 'coach_messages') {
          const gone = (row: Row) =>
            row.thread_id === deletedThread || !threads.has(row.thread_id as number);
          const error = given.some(gone)
            ? refused('23503', 'violates foreign key constraint')
            : given.some((row) => !Array.isArray(row.content) || row.content.length > 50)
              ? refused('23514', 'violates check constraint')
              : given.some((row) => takenKeys.includes(row.message_key as string))
                ? refused('23505', 'violates unique constraint')
                : undefined;
          if (error) {
            const failed = { then: (resolve: (value: unknown) => void) => resolve(error) };
            const builder = { ...failed, select: () => builder, order: () => builder };
            return builder;
          }
        }
        const list = given.map((row) => ({ ...row, id: nextId++ }));
        if (table === 'coach_threads') list.forEach((row) => threads.add(row.id));
        inserted.push({ table, rows: list });
        return query(table, list);
      },
      update: (values: Row) => {
        updated.push({ table, values });
        return query(table);
      },
      delete: () => {
        const values: unknown[] = [];
        const filter = {
          eq: (_column: string, value: unknown) => {
            values.push(value);
            return filter;
          },
          in: (_column: string, list: unknown[]) => {
            values.push(...list);
            return filter;
          },
          then: (resolve: (value: unknown) => void) => {
            if (table === 'coach_threads') threads.delete(values[0] as number);
            deleted.push([table, ...values].join(' '));
            resolve({ error: null });
          },
        };
        return filter;
      },
    }),
    rpc: (name: string) => {
      const value = name in rpc ? rpc[name] : name === 'ai_access' ? { allowed: true } : [];
      return Promise.resolve({
        data: typeof value === 'function' ? value() : value,
        error: null,
      });
    },
    storage: {
      from: (bucket: string) => ({
        upload: (
          path: string,
          body: Uint8Array,
          options: { contentType?: string; upsert?: boolean },
        ) => {
          const upload = uploads++;
          if (bucket !== MEDIA_BUCKET) return Promise.resolve(refused('404', 'Bucket not found'));
          if (options.contentType !== 'image/jpeg' && options.contentType !== 'audio/mp4') {
            return Promise.resolve(refused('415', 'mime type not supported'));
          }
          if (body.byteLength > 1_500_000) return Promise.resolve(refused('413', 'Too large'));
          if (objects.has(path) && !options.upsert) {
            return Promise.resolve(refused('409', 'The resource already exists'));
          }
          if (failingUploads.includes(upload)) return Promise.resolve(refused('500', 'down'));
          objects.set(path, body);
          return Promise.resolve({ data: { path }, error: null });
        },
        remove: (paths: string[]) => {
          if (bucket !== MEDIA_BUCKET) return Promise.resolve(refused('404', 'Bucket not found'));
          const gone = paths.filter((path) => objects.delete(path));
          removed.push(...gone);
          return Promise.resolve({ data: gone.map((name) => ({ name })), error: null });
        },
      }),
    },
  } as unknown as ChatContext['supabase'];
  return { client, inserted, updated, deleted, objects, removed, threads };
}

const STARTED = { allowed: true, reason: null, call_id: 'call-1', max_output_tokens: 2048 };

function context(
  model: FakeModel,
  rpc: Record<string, unknown> = {},
  tables = {},
  failures: Failures = {},
) {
  const db = database(
    { start_ai_call: STARTED, count_ai_call: STARTED, record_ai_usage: 0.001, ...rpc },
    tables,
    failures,
  );
  const ctx: ChatContext = { supabase: db.client, admin: db.client, userId: 'user-1', model };
  return { ...db, ctx };
}

const ask = (body: unknown) =>
  new Request('http://localhost/coach-chat', {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

const MESSAGE = { message: 'Did I eat enough protein?', language: 'en', today: '2026-10-30' };

/** The events of a streamed answer. */
async function events(response: Response): Promise<ChatEvent[]> {
  const text = await response.text();
  return text
    .split('\n\n')
    .filter(Boolean)
    .map((block) => {
      const [event, data] = block.split('\n');
      return { event: event.slice(7), ...JSON.parse(data.slice(6)) } as ChatEvent;
    });
}

Deno.test('answers a new message in a new thread, with its expression first', async () => {
  const model = new FakeModel([
    { type: 'text', text: '[[hap' },
    { type: 'text', text: 'py]] Yes, ' },
    { type: 'text', text: '140 g!' },
  ]);
  const { ctx, inserted } = context(model);

  const response = await handleChatRequest(ask(MESSAGE), ctx);

  assertEquals(response.headers.get('content-type'), 'text/event-stream');
  assertEquals(await events(response), [
    // The thread first, so that the app keeps it however the answer ends.
    { event: 'thread', threadId: 100 },
    { event: 'expression', expression: 'happy' },
    { event: 'text', text: 'Yes, ' },
    { event: 'text', text: '140 g!' },
    { event: 'done', threadId: 100, messageId: 102 },
  ]);
  assertEquals(inserted[0], { table: 'coach_threads', rows: [{ user_id: 'user-1', id: 100 }] });
  assertEquals(
    inserted[1].rows.map(({ role, content, expression }) => ({ role, content, expression })),
    [
      {
        role: 'user',
        content: [{ type: 'text', text: 'Did I eat enough protein?' }],
        expression: undefined,
      },
      { role: 'bite', content: [{ type: 'text', text: 'Yes, 140 g!' }], expression: 'happy' },
    ],
  );
  assertEquals(inserted[1].rows[1].input_tokens, FAKE_USAGE.inputTokens);
});

Deno.test('tells the model who it is and what the user is up to', async () => {
  const model = new FakeModel([{ type: 'text', text: '[[neutral]] Hi.' }]);
  const { ctx } = context(model, {
    day_nutrition: [
      {
        day: '2026-10-30',
        kcal: 1450,
        protein_g: 95,
        carbs_g: 140,
        fat_g: 50,
        target_calories: 2300,
        target_protein_g: 160,
        target_carbs_g: 250,
        target_fat_g: 70,
      },
    ],
  });

  await (await handleChatRequest(ask({ ...MESSAGE, language: 'tr' }), ctx)).text();

  const { system, tools, messages } = model.requests[0];
  // The rules alone, the same for everyone; the snapshot goes with the message, as data.
  assertEquals(system!.startsWith('You are Bite'), true);
  assertEquals(system!.includes('Eaten today'), false);
  assertEquals(tools?.map((tool) => tool.name).includes('get_meal_log'), true);
  const [snapshot, message] = messages[0].parts as { type: 'text'; text: string }[];
  assertEquals(snapshot.text.startsWith('<snapshot>'), true);
  assertEquals(snapshot.text.includes('Reply in: Turkish'), true);
  assertEquals(snapshot.text.includes('Eaten today: 1450 kcal · 95 g protein'), true);
  assertEquals(message, {
    type: 'text',
    text: '<message>\nDid I eat enough protein?\n</message>',
  });
});

Deno.test('looks things up with a tool, then answers', async () => {
  const model = new FakeModel(
    [{ type: 'toolCall', id: 'c1', name: 'get_records', args: {}, signature: 's1' }],
    [{ type: 'text', text: '[[surprised]] A new squat record!' }],
  );
  const { ctx, inserted } = context(model, {
    start_ai_call: STARTED,
    record_history: [
      { exercise_id: 'squat', kind: 'weight', achieved_on: '2026-10-29', weight_kg: 120 },
    ],
  });

  const answer = await events(await handleChatRequest(ask(MESSAGE), ctx));

  assertEquals(answer.slice(0, 4), [
    { event: 'thread', threadId: 100 },
    { event: 'tool_start', name: 'get_records' },
    { event: 'tool_end', name: 'get_records' },
    { event: 'expression', expression: 'surprised' },
  ]);
  const second = model.requests[1].messages;
  assertEquals(second[1], {
    role: 'model',
    parts: [{ type: 'toolCall', id: 'c1', name: 'get_records', args: {}, signature: 's1' }],
  });
  assertEquals(second[2].parts[0].type, 'toolResult');
  assertEquals(inserted[1].rows[1].content, [
    { type: 'toolCall', id: 'c1', name: 'get_records', args: {}, signature: 's1' },
    {
      type: 'toolResult',
      id: 'c1',
      name: 'get_records',
      result: [
        {
          exercise: 'squat',
          kind: 'weight',
          on: '2026-10-29',
          value: undefined,
          previous: undefined,
          weightKg: 120,
          reps: undefined,
          seconds: undefined,
          meters: undefined,
        },
      ],
    },
    { type: 'text', text: 'A new squat record!' },
  ]);
  // Both requests are counted.
  assertEquals(inserted[1].rows[1].input_tokens, 2 * FAKE_USAGE.inputTokens);
});

Deno.test('says why when the user may not use Bite, and keeps nothing of it', async () => {
  const { ctx, inserted, deleted } = context(new FakeModel(), {
    ai_access: { allowed: false, reason: 'limit_reached' },
  });

  assertEquals(await events(await handleChatRequest(ask(MESSAGE), ctx)), [
    { event: 'error', reason: 'limit_reached' },
  ]);
  // Nothing is written before the access is checked.
  assertEquals([inserted, deleted], [[], []]);
});

Deno.test(
  "says when Bite is paused for everyone, as the month's AI spend reached the limit",
  async () => {
    const { ctx, inserted } = context(new FakeModel(), {
      ai_access: { allowed: false, reason: 'service_paused' },
    });

    assertEquals(await events(await handleChatRequest(ask(MESSAGE), ctx)), [
      { event: 'error', reason: 'service_paused' },
    ]);
    assertEquals(inserted, []);
  },
);

Deno.test('goes on with a thread, reading its earlier messages as text', async () => {
  const model = new FakeModel([{ type: 'text', text: '[[happy]] Sure.' }]);
  const { ctx, inserted } = context(
    model,
    {},
    {
      coach_threads: [{ id: 7 }],
      coach_messages: [
        {
          role: 'bite',
          expression: 'happy',
          content: [
            { type: 'toolCall', name: 'get_plan', args: {} },
            { type: 'text', text: 'Push day.' },
          ],
        },
        { role: 'user', content: [{ type: 'text', text: 'What is today?' }] },
      ],
    },
  );

  const answer = await events(await handleChatRequest(ask({ ...MESSAGE, threadId: 7 }), ctx));

  // Newest first from the database, oldest first to the model, Bite's with its face.
  assertEquals(model.requests[0].messages.slice(0, 2), [
    { role: 'user', parts: [{ type: 'text', text: 'What is today?' }] },
    { role: 'model', parts: [{ type: 'text', text: '[[happy]] Push day.' }] },
  ]);
  assertEquals(answer.at(-1), { event: 'done', threadId: 7, messageId: 101 });
  assertEquals(
    inserted.map(({ table }) => table),
    ['coach_messages'],
  );
});

Deno.test('refuses a thread the user cannot read, and a request that is not valid', async () => {
  const { ctx } = context(new FakeModel(), {}, { coach_threads: [] });

  const missing = await handleChatRequest(ask({ ...MESSAGE, threadId: 7 }), ctx);
  assertEquals([missing.status, await missing.json()], [404, { error: 'thread_not_found' }]);

  const invalid = await handleChatRequest(ask({ ...MESSAGE, language: 'fr' }), ctx);
  assertEquals(invalid.status, 400);
  const notJson = await handleChatRequest(ask('{'), ctx);
  assertEquals(notJson.status, 400);
  const get = await handleChatRequest(new Request('http://localhost/coach-chat'), ctx);
  assertEquals(get.status, 405);
});

Deno.test('drops a new thread when the request is refused after it began', async () => {
  const { ctx, inserted, deleted } = context(new FakeModel(), {
    start_ai_call: {
      allowed: false,
      reason: 'call_in_progress',
      call_id: null,
      max_output_tokens: null,
    },
  });

  assertEquals(await events(await handleChatRequest(ask(MESSAGE), ctx)), [
    { event: 'thread', threadId: 100 },
    { event: 'error', reason: 'call_in_progress', dropped: true },
  ]);
  assertEquals(
    inserted.map(({ table }) => table),
    ['coach_threads'],
  );
  assertEquals(deleted, ['coach_threads 100']);
});

Deno.test("takes a later request's face off, and goes on after a space", async () => {
  const model = new FakeModel(
    [
      { type: 'text', text: '[[neutral]] Let me look.' },
      { type: 'toolCall', name: 'get_records', args: {} },
    ],
    [{ type: 'text', text: '[[happy]] You hit 120 kg!' }],
  );
  const { ctx, inserted } = context(model);

  const answer = await events(await handleChatRequest(ask(MESSAGE), ctx));

  assertEquals(
    answer.filter((e) => e.event === 'expression'),
    [{ event: 'expression', expression: 'neutral' }],
  );
  const said = answer.flatMap((e) => (e.event === 'text' ? [e.text] : [])).join('');
  assertEquals(said, 'Let me look. You hit 120 kg!');
  assertEquals((inserted[1].rows[1].content as { text?: string }[]).at(-1)?.text, said);
});

Deno.test('keeps nothing of a question the model blocked', async () => {
  const blocked = context(new FakeModel({ parts: [], usage: FAKE_USAGE, finish: 'blocked' }));
  assertEquals(await events(await handleChatRequest(ask(MESSAGE), blocked.ctx)), [
    { event: 'thread', threadId: 100 },
    { event: 'error', reason: 'blocked', dropped: true },
  ]);
  assertEquals(blocked.deleted, ['coach_threads 100']);
});

Deno.test('says why when an answer comes without text, and keeps the question', async () => {
  const faceOnly = context(new FakeModel([{ type: 'text', text: '[[sad]]' }]));
  assertEquals((await events(await handleChatRequest(ask(MESSAGE), faceOnly.ctx))).at(-1), {
    event: 'error',
    reason: 'unavailable',
  });
  // The question stays in its thread without an answer, as the app shows it.
  assertEquals(
    faceOnly.inserted.map(({ table }) => table),
    ['coach_threads', 'coach_messages'],
  );
  assertEquals(
    faceOnly.inserted[1].rows.map(({ role }) => role),
    ['user'],
  );
  assertEquals(faceOnly.deleted, []);
});

/** A model the provider refuses outright, as a token count over its rate: nothing is billed. */
class RateLimitedModel extends FakeModel {
  override countTokens(_request: ModelRequest): Promise<number> {
    return Promise.reject(
      new ModelError('rate limited', { status: 429, retryable: true, billed: false }),
    );
  }
}

Deno.test('keeps nothing when the provider refuses the request outright', async () => {
  const { ctx, inserted, deleted } = context(new RateLimitedModel());

  assertEquals(await events(await handleChatRequest(ask(MESSAGE), ctx)), [
    { event: 'thread', threadId: 100 },
    { event: 'error', reason: 'unavailable', dropped: true },
  ]);
  assertEquals(
    inserted.map(({ table }) => table),
    ['coach_threads'],
  );
  assertEquals(deleted, ['coach_threads 100']);
});

Deno.test('leaves a thread to drop that another request answered in meanwhile', async () => {
  const { ctx, deleted } = context(new RateLimitedModel(), {}, { coach_messages: [{ id: 5 }] });

  const answer = await events(await handleChatRequest(ask(MESSAGE), ctx));

  assertEquals(answer.at(-1), { event: 'error', reason: 'unavailable' });
  assertEquals(deleted, []);
});

Deno.test('keeps what was said when the budget runs out after a lookup', async () => {
  const model = new FakeModel([
    { type: 'text', text: '[[neutral]] Let me check.' },
    { type: 'toolCall', name: 'get_records', args: {} },
  ]);
  const { ctx, inserted } = context(model);
  // The budget is enough for the check before the thread and the first request, not the second.
  const client = ctx.supabase as unknown as { rpc: (name: string, args?: unknown) => unknown };
  const rpc = client.rpc;
  let asked = 0;
  client.rpc = (name, args) =>
    name === 'ai_access' && asked++ > 1
      ? Promise.resolve({ data: { allowed: false, reason: 'limit_reached' }, error: null })
      : rpc(name, args);

  const answer = await events(await handleChatRequest(ask(MESSAGE), ctx));

  assertEquals(answer.at(-1), {
    event: 'done',
    threadId: 100,
    messageId: 102,
    interrupted: 'refused',
    reason: 'limit_reached',
  });
  assertEquals(inserted.length, 2);
});

Deno.test('says an answer cut at the token limit stopped short', async () => {
  const cut = {
    parts: [{ type: 'text' as const, text: '[[happy]] Your week was' }],
    usage: FAKE_USAGE,
    finish: 'length' as const,
  };
  const { ctx, inserted } = context(new FakeModel(cut));

  const answer = await events(await handleChatRequest(ask(MESSAGE), ctx));

  assertEquals(answer.at(-1), { event: 'done', threadId: 100, messageId: 102, interrupted: 'cut' });
  assertEquals(inserted[1].rows[1].interrupted, 'cut');
});

Deno.test('says an answer the model broke off failed, and keeps what was said', async () => {
  // The second request finds no turn left, and fails.
  const model = new FakeModel([
    { type: 'text', text: '[[neutral]] Let me check.' },
    { type: 'toolCall', name: 'get_records', args: {} },
  ]);
  const { ctx, inserted } = context(model);

  const answer = await events(await handleChatRequest(ask(MESSAGE), ctx));

  assertEquals(answer.at(-1), {
    event: 'done',
    threadId: 100,
    messageId: 102,
    interrupted: 'failed',
    reason: 'unavailable',
  });
  assertEquals(inserted.length, 2);
});

/** A stream that fails at once with `error`, before any event. */
function failing(error: ModelError): AsyncIterable<StreamEvent> {
  return { [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(error) }) };
}

const STALLED = () =>
  new ModelError('Gemini: the answer stalled', { status: 504, retryable: true, billed: true });

/** A model whose every request fails at the provider, after it was made. */
class FailingModel extends FakeModel {
  override stream(_request: ModelRequest): AsyncIterable<StreamEvent> {
    return failing(new ModelError('overloaded', { status: 503, retryable: true, billed: true }));
  }
}

/** A model whose first `stalls` requests stall before a word, as Vertex at times does (#796). */
class StallingModel extends FakeModel {
  #stalled = 0;
  constructor(
    turns: ConstructorParameters<typeof FakeModel>,
    private readonly stalls = 1,
  ) {
    super(...turns);
  }
  override stream(request: ModelRequest): AsyncIterable<StreamEvent> {
    if (this.#stalled < this.stalls) {
      this.#stalled++;
      return failing(STALLED());
    }
    return super.stream(request);
  }
}

/** The model each call of the user's was started on, as `start_ai_call` prices it. */
function startedModels(ctx: ChatContext): string[] {
  const started: string[] = [];
  const admin = ctx.admin as unknown as { rpc: (name: string, args: unknown) => unknown };
  const rpc = admin.rpc.bind(admin);
  admin.rpc = (name, args) => {
    if (name === 'start_ai_call') started.push((args as { model: string }).model);
    return rpc(name, args);
  };
  return started;
}

Deno.test('asks the fallback model when the answer stalls before a word', async () => {
  const model = new StallingModel([[{ type: 'text', text: '[[happy]] Plenty.' }]]);
  const { ctx } = context(model);
  const started = startedModels(ctx);

  const answer = await events(await handleChatRequest(ask(MESSAGE), ctx));

  // The second request goes to the fallback, and its call is priced by it.
  assertEquals(started, ['fake', 'fake-fallback']);
  assertEquals(model.requests.at(-1)?.fallback, true);

  assertEquals(answer.at(-1)?.event, 'done');
  assertEquals(
    answer.filter((event) => event.event === 'text'),
    [{ event: 'text', text: 'Plenty.' }],
  );
});

Deno.test('stays on the fallback model for the rest of the turn', async () => {
  const model = new StallingModel([
    [{ type: 'toolCall', id: 'c1', name: 'get_records', args: {} }],
    [{ type: 'text', text: '[[happy]] A new record!' }],
  ]);
  const { ctx } = context(model, { record_history: [] });
  const started = startedModels(ctx);

  await events(await handleChatRequest(ask(MESSAGE), ctx));

  // The lookup's round after the stall, and the answer's after it, both on the fallback, which
  // waits the usual time, as nothing follows it.
  assertEquals(started, ['fake', 'fake-fallback', 'fake-fallback']);
  assertEquals(
    model.requests.map(({ fallback, fallbackNext }) => ({ fallback, fallbackNext })),
    [
      { fallback: true, fallbackNext: undefined },
      { fallback: true, fallbackNext: undefined },
    ],
  );
});

Deno.test("waits less for the model's first part while the fallback can follow", async () => {
  const model = new FakeModel([{ type: 'text', text: '[[happy]] Yes.' }]);
  const { ctx } = context(model);

  await events(await handleChatRequest(ask(MESSAGE), ctx));

  assertEquals(model.requests[0]?.fallbackNext, true);
  assertEquals(model.requests[0]?.fallback, undefined);
});

Deno.test('asks once more only once a turn, then says it could not answer', async () => {
  const model = new StallingModel([[{ type: 'text', text: 'Never said.' }]], 2);
  const { ctx } = context(model);

  const answer = await events(await handleChatRequest(ask(MESSAGE), ctx));

  assertEquals(answer.at(-1), { event: 'error', reason: 'unavailable' });
  assertEquals(model.requests.length, 0);
});

Deno.test(
  'keeps the question when a stalled round is asked again and the provider refuses it',
  async () => {
    class StallThenRefuse extends StallingModel {
      #counted = 0;
      override countTokens(request: ModelRequest): Promise<number> {
        // The first request's count goes through; the second try's is refused, unbilled.
        if (this.#counted++ === 0) return super.countTokens(request);
        return Promise.reject(
          new ModelError('rate limited', { status: 429, retryable: true, billed: false }),
        );
      }
    }
    const { ctx, inserted, deleted } = context(new StallThenRefuse([]));

    assertEquals(await events(await handleChatRequest(ask(MESSAGE), ctx)), [
      { event: 'thread', threadId: 100 },
      { event: 'error', reason: 'unavailable' },
    ]);
    assertEquals(
      inserted.map(({ table }) => table),
      ['coach_threads', 'coach_messages'],
    );
    assertEquals(deleted, []);
  },
);

Deno.test(
  'asks the fallback of a round that started in the first minute and stalled after it',
  async () => {
    const now = Date.now;
    class StallPastMinute extends FakeModel {
      override stream(request: ModelRequest): AsyncIterable<StreamEvent> {
        if (this.requests.length > 0) return super.stream(request);
        this.requests.push(request);
        // The round started in the turn's first minute, and stalls after it.
        const late = now() + 61_000;
        Date.now = () => late;
        return failing(STALLED());
      }
    }
    const model = new StallPastMinute([{ type: 'text', text: '[[happy]] Plenty.' }]);
    const { ctx } = context(model);
    try {
      const answer = await events(await handleChatRequest(ask(MESSAGE), ctx));
      assertEquals(
        model.requests.map(({ fallback, fallbackNext }) => ({ fallback, fallbackNext })),
        [
          { fallback: undefined, fallbackNext: true },
          { fallback: true, fallbackNext: undefined },
        ],
      );
      assertEquals(answer.at(-1)?.event, 'done');
    } finally {
      Date.now = now;
    }
  },
);

Deno.test("does not ask again a round that started past the turn's first minute", async () => {
  const now = Date.now;
  class LateStall extends FakeModel {
    override stream(request: ModelRequest): AsyncIterable<StreamEvent> {
      if (this.requests.length === 0) {
        // A lookup first, after which the turn has run past its first minute.
        const late = now() + 61_000;
        Date.now = () => late;
        return super.stream(request);
      }
      this.requests.push(request);
      return failing(STALLED());
    }
  }
  const model = new LateStall([{ type: 'toolCall', id: 'c1', name: 'get_records', args: {} }]);
  const { ctx } = context(model, { record_history: [] });
  try {
    const answer = await events(await handleChatRequest(ask(MESSAGE), ctx));
    // The late round waited the usual time, as no fallback could follow, and is not asked again.
    assertEquals(model.requests.length, 2);
    assertEquals(model.requests[1]?.fallbackNext, undefined);
    assertEquals(answer.at(-1)?.event, 'error');
  } finally {
    Date.now = now;
  }
});

Deno.test('does not ask again a round that stalled after it began', async () => {
  class StallAfterWord extends FakeModel {
    override async *stream(request: ModelRequest): AsyncIterable<StreamEvent> {
      this.requests.push(request);
      yield { type: 'text', text: 'Protein is ' };
      throw STALLED();
    }
  }
  const model = new StallAfterWord();
  const { ctx } = context(model);

  const answer = await events(await handleChatRequest(ask(MESSAGE), ctx));

  assertEquals(model.requests.length, 1);
  assertEquals(answer.at(-1), {
    event: 'done',
    threadId: 100,
    messageId: 102,
    interrupted: 'failed',
    reason: 'unavailable',
  });
});

Deno.test('keeps the question when the model fails before a word', async () => {
  const { ctx, inserted, deleted } = context(new FailingModel());

  assertEquals(await events(await handleChatRequest(ask(MESSAGE), ctx)), [
    { event: 'thread', threadId: 100 },
    { event: 'error', reason: 'unavailable' },
  ]);
  assertEquals(
    inserted.map(({ table }) => table),
    ['coach_threads', 'coach_messages'],
  );
  assertEquals(deleted, []);
});

Deno.test('drops a new thread, and says so, when the model could not be asked', async () => {
  const { ctx, inserted, deleted } = context(new FakeModel());
  const client = ctx.supabase as unknown as { rpc: (name: string, args?: unknown) => unknown };
  const rpc = client.rpc;
  client.rpc = (name, args) =>
    name === 'start_ai_call'
      ? Promise.resolve({ data: null, error: { message: 'down' } })
      : rpc(name, args);

  assertEquals(await events(await handleChatRequest(ask(MESSAGE), ctx)), [
    { event: 'thread', threadId: 100 },
    { event: 'error', reason: 'unavailable', dropped: true },
  ]);
  assertEquals(
    inserted.map(({ table }) => table),
    ['coach_threads'],
  );
  assertEquals(deleted, ['coach_threads 100']);
});

Deno.test('keeps nothing when the answer is stopped before anything began', async () => {
  const model = new FakeModel([{ type: 'text', text: '[[happy]] Sure.' }]);
  const { ctx, inserted, deleted } = context(model);

  const response = await handleChatRequest(ask(MESSAGE), ctx);
  await response.body!.cancel();
  for (let tick = 0; tick < 20; tick++) await new Promise((resolve) => setTimeout(resolve, 0));

  // Not even a thread: the stop is seen before one would be made.
  assertEquals([model.requests, inserted, deleted], [[], [], []]);
});

const REQUEST = '7b0f4d0e-2f6c-4c1a-9d43-5d0a8f1c2e11';

Deno.test('stops when the app says so, though its request was not closed', async () => {
  const model = new FakeModel([{ type: 'text', text: '[[happy]] Sure.' }]);
  const { ctx, inserted, deleted } = context(
    model,
    {},
    {
      coach_stops: [{ request_id: REQUEST }],
    },
  );

  const answer = await events(
    await handleChatRequest(ask({ ...MESSAGE, requestId: REQUEST }), ctx),
  );

  assertEquals([answer, model.requests, inserted], [[], [], []]);
  // Its stop goes once the answer ended, and only the user's own.
  assertEquals(deleted, [`coach_stops ${REQUEST} user-1`]);
});

Deno.test(
  'gives the place up within a look when the app stops an answer the model stalls on',
  async () => {
    const stops: Row[] = [];
    const model = new FakeModel(STALLS);
    const { ctx, inserted } = context(model, {}, { coach_stops: stops });
    const rpcs: string[] = [];
    const admin = ctx.admin as unknown as { rpc: (name: string, args: unknown) => unknown };
    const rpc = admin.rpc.bind(admin);
    admin.rpc = (name, args) => {
      rpcs.push(name);
      return rpc(name, args);
    };
    // The app stops while the model sends nothing, as when it left the chat.
    setTimeout(() => stops.push({ request_id: REQUEST }), 20);
    const started = Date.now();

    const answer = await events(
      await handleChatRequest(ask({ ...MESSAGE, requestId: REQUEST }), { ...ctx, stopCheckMs: 5 }),
    );

    // At once, not when the model's wait would run out.
    assertEquals(Date.now() - started < 1000, true);
    // The call is recorded, which gives the user's place up for the next message.
    assertEquals(rpcs.includes('record_ai_usage'), true);
    // Nothing was said; the question reached the model, so it stays, as after any stop.
    assertEquals(answer, [
      { event: 'thread', threadId: 100 },
      { event: 'error', reason: 'unavailable' },
    ]);
    assertEquals(
      inserted[1].rows.map((row) => row.role),
      ['user'],
    );
  },
);

Deno.test(
  'bills nothing and keeps no question when stopped while the call is counted',
  async () => {
    const stops: Row[] = [];
    const model = new FakeModel(STALLS);
    const { ctx, inserted } = context(model, {}, { coach_stops: stops });
    const recorded: unknown[] = [];
    const admin = ctx.admin as unknown as { rpc: (name: string, args: unknown) => unknown };
    const rpc = admin.rpc.bind(admin);
    admin.rpc = (name, args) => {
      if (name === 'record_ai_usage') recorded.push(args);
      // The app stops as the call is counted, which takes a moment.
      if (name !== 'count_ai_call') return rpc(name, args);
      stops.push({ request_id: REQUEST });
      return new Promise((resolve) => setTimeout(() => resolve(rpc(name, args)), 30));
    };

    await events(
      await handleChatRequest(ask({ ...MESSAGE, requestId: REQUEST }), { ...ctx, stopCheckMs: 5 }),
    );

    // Nothing reached the model: the call costs nothing, and the question is not kept.
    assertEquals(model.requests.length, 0);
    assertEquals(recorded, [
      {
        call_id: 'call-1',
        input_tokens: 0,
        cached_input_tokens: 0,
        output_tokens: 0,
        thinking_tokens: 0,
        known: true,
        given: undefined,
        failure: 'stopped',
      },
    ]);
    assertEquals(
      inserted.filter((insert) => insert.table === 'coach_messages'),
      [],
    );
  },
);

/** A model whose answer the app stops once `when` holds for one of its events. */
function stoppedWhen(model: FakeModel, stops: Row[], when: (event: StreamEvent) => boolean) {
  const stream = model.stream.bind(model);
  model.stream = async function* (request) {
    for await (const event of stream(request)) {
      yield event;
      if (when(event)) stops.push({ request_id: REQUEST });
    }
  };
}

Deno.test('keeps what was said when the app stops the answer as it comes', async () => {
  const stops: Row[] = [];
  const model = new FakeModel([
    { type: 'text', text: '[[happy]] Rest ' },
    { type: 'text', text: 'is key.' },
  ]);
  const { ctx, inserted } = context(model, {}, { coach_stops: stops });
  // The app stops once the first words came, and the next look sees it.
  stoppedWhen(model, stops, (event) => event.type === 'text');
  const recorded: unknown[] = [];
  const admin = ctx.admin as unknown as { rpc: (name: string, args: unknown) => unknown };
  const rpc = admin.rpc.bind(admin);
  admin.rpc = (name, args) => {
    if (name === 'record_ai_usage') recorded.push((args as { failure?: string }).failure);
    return rpc(name, args);
  };

  const answer = await events(
    await handleChatRequest(ask({ ...MESSAGE, requestId: REQUEST }), { ...ctx, stopCheckMs: 0 }),
  );

  assertEquals(answer.at(-1), {
    event: 'done',
    threadId: 100,
    messageId: 102,
    interrupted: 'stopped',
  });
  assertEquals((inserted[1].rows[1].content as { text?: string }[]).at(-1)?.text, 'Rest');
  // and that it was stopped, for when the chat is read back.
  assertEquals(inserted[1].rows[1].interrupted, 'stopped');
  // The call is counted as stopped, not as left behind (ADR 0195).
  assertEquals(recorded, ['stopped']);
});

Deno.test('keeps an answer whole when its stop comes with its end', async () => {
  const stops: Row[] = [];
  const model = new FakeModel([{ type: 'text', text: '[[happy]] Rest is key.' }]);
  const { ctx, inserted } = context(model, {}, { coach_stops: stops });
  stoppedWhen(model, stops, (event) => event.type === 'text');

  const answer = await events(
    await handleChatRequest(ask({ ...MESSAGE, requestId: REQUEST }), { ...ctx, stopCheckMs: 0 }),
  );

  assertEquals(answer.at(-1), { event: 'done', threadId: 100, messageId: 102 });
  // What the round used is kept with it.
  assertEquals(inserted[1].rows[1].output_tokens, FAKE_USAGE.outputTokens);
  assertEquals(inserted[1].rows[1].interrupted, null);
});

Deno.test('makes no more lookups once the app stops the answer', async () => {
  const stops: Row[] = [];
  const calls = ['oats', 'rice', 'eggs'].map((query, i) => ({
    type: 'toolCall' as const,
    id: `c${i}`,
    name: 'search_foods',
    args: { query },
  }));
  const model = new FakeModel(calls);
  let searched = 0;
  // The app stops while the first lookup runs.
  const search = () => {
    searched++;
    stops.push({ request_id: REQUEST });
    return [];
  };
  const { ctx, inserted } = context(model, { search_foods: search }, { coach_stops: stops });

  const answer = await events(
    await handleChatRequest(ask({ ...MESSAGE, requestId: REQUEST }), ctx),
  );

  assertEquals([searched, model.requests.length], [1, 1]);
  assertEquals(answer.filter((e) => e.event === 'tool_start').length, 1);
  // Nothing was said, so only the question is kept, without lookups left half done.
  assertEquals(
    inserted.map((i) => i.table),
    ['coach_threads', 'coach_messages'],
  );
  assertEquals(inserted[1].rows.length, 1);
});

Deno.test(
  'makes no more lookups once the thread is deleted, as by a withdrawn consent',
  async () => {
    const model = new FakeModel(
      [{ type: 'toolCall', id: 'c0', name: 'search_foods', args: { query: 'oats' } }],
      [{ type: 'text', text: '[[neutral]] Oats.' }],
    );
    // The consent is withdrawn while the lookup runs, which deletes the thread.
    const search = () => {
      db.threads.delete(100);
      return [];
    };
    const db = context(model, { search_foods: search });

    const answer = await events(await handleChatRequest(ask(PHOTO_MESSAGE), db.ctx));

    // Nothing more went to the model, and nothing was written into the thread, not even its photos.
    assertEquals(model.requests.length, 1);
    assertEquals(answer.at(-1), { event: 'error', reason: 'not_saved' });
    assertEquals(db.objects.size, 0);
    assertEquals(
      db.inserted.map((i) => i.table),
      ['coach_threads'],
    );
  },
);

Deno.test('says the consent is needed when the new thread is refused for want of it', async () => {
  const model = new FakeModel([{ type: 'text', text: '[[happy]] Yes.' }]);
  const { ctx, inserted } = context(model, {}, {}, { threadRefused: true });

  const answer = await events(await handleChatRequest(ask(MESSAGE), ctx));

  assertEquals(answer, [{ event: 'error', reason: 'consent_required' }]);
  assertEquals(model.requests.length, 0);
  assertEquals(inserted, []);
});

Deno.test('takes only a request id that is one', async () => {
  const { ctx } = context(new FakeModel());
  const response = await handleChatRequest(ask({ ...MESSAGE, requestId: 'not-an-id' }), ctx);
  assertEquals(response.status, 400);
});

Deno.test('answers more lookups than a round may make with an error', async () => {
  const many = Array.from({ length: 7 }, (_, i) => ({
    type: 'toolCall' as const,
    id: `c${i}`,
    name: 'search_foods',
    args: { query: 'oats' },
  }));
  const model = new FakeModel(many, [{ type: 'text', text: '[[neutral]] Oats.' }]);
  const { ctx } = context(model);

  const answer = await events(await handleChatRequest(ask(MESSAGE), ctx));

  assertEquals(answer.filter((e) => e.event === 'tool_start').length, 5);
  const results = model.requests[1].messages[2].parts as { result: unknown }[];
  assertEquals(results.at(-1)?.result, { error: 'At most 5 lookups at once; ask for fewer.' });
});

Deno.test('tells Bite when its lookups are used up, and asks once more for an answer', async () => {
  const search = (id: string) => [
    { type: 'toolCall' as const, id, name: 'search_exercises', args: { queries: ['press'] } },
  ];
  const model = new FakeModel(...['c1', 'c2', 'c3', 'c4', 'c5', 'c6'].map(search), [
    { type: 'text', text: '[[sad]] I found nothing to swap it for.' },
  ]);
  const { ctx, inserted } = context(model);

  const answer = await events(await handleChatRequest(ask(MESSAGE), ctx));

  assertEquals(
    model.requests.map((request) => request.toolChoice),
    ['auto', 'auto', 'auto', 'auto', 'auto', 'none', 'none'],
  );
  // Without a card in this answer, Bite is told it can make none now (#402).
  assertEquals(model.requests[5].messages.at(-1)?.parts.at(-1), {
    type: 'text',
    text: NO_LOOKUPS_NOR_CARDS,
  });
  // The call the last round made anyway is not run, but answered.
  assertEquals(answer.filter((e) => e.event === 'tool_start').length, 5);
  assertEquals(model.requests[6].messages.at(-1)?.parts, [
    {
      type: 'toolResult',
      id: 'c6',
      name: 'search_exercises',
      result: { error: NO_LOOKUPS_LEFT },
    },
  ]);
  assertEquals(
    (inserted[1].rows[1].content as { text?: string }[]).at(-1)?.text,
    'I found nothing to swap it for.',
  );
});

Deno.test('lets Bite speak of a card its last lookup made', async () => {
  const search = (id: string) => [
    { type: 'toolCall' as const, id, name: 'search_exercises', args: { queries: ['press'] } },
  ];
  const to = { calories: 2100, proteinG: 150, carbsG: 210, fatG: 70 };
  const model = new FakeModel(
    ...['c1', 'c2', 'c3', 'c4'].map(search),
    [{ type: 'toolCall', id: 'c5', name: 'propose_targets_change', args: to }],
    [{ type: 'text', text: '[[happy]] Here is what I would change.' }],
  );
  const { ctx } = context(model, { propose_coach_change: 42 });

  await events(await handleChatRequest(ask(MESSAGE), ctx));

  assertEquals(model.requests[5].messages.at(-1)?.parts.at(-1), {
    type: 'text',
    text: NO_LOOKUPS_LEFT,
  });
});

Deno.test('asks once more though Bite said something before its lookups', async () => {
  const search = (id: string) => [
    { type: 'toolCall' as const, id, name: 'search_exercises', args: { queries: ['press'] } },
  ];
  const model = new FakeModel(
    [{ type: 'text', text: '[[neutral]] Let me check your workouts.' }, ...search('c1')],
    ...['c2', 'c3', 'c4', 'c5', 'c6'].map(search),
    [{ type: 'text', text: 'I found nothing to swap it for.' }],
  );
  const { ctx, inserted } = context(model);

  await events(await handleChatRequest(ask(MESSAGE), ctx));

  assertEquals(model.requests.length, 7);
  assertEquals(
    (inserted[1].rows[1].content as { text?: string }[]).at(-1)?.text,
    'Let me check your workouts. I found nothing to swap it for.',
  );
});

Deno.test(
  'tells Bite of a missing card, and once no lookups are left that it made none',
  async () => {
    const search = (id: string) => [
      { type: 'toolCall' as const, id, name: 'search_exercises', args: { queries: ['press'] } },
    ];
    // Once none is left, Bite says it could not make it (#402).
    const late = new FakeModel(
      ...['c1', 'c2', 'c3', 'c4', 'c5'].map(search),
      [{ type: 'text', text: "[[happy]] I've proposed a new plan." }],
      [{ type: 'text', text: 'Sorry, I could not make it this time.' }],
    );
    await events(await handleChatRequest(ask(MESSAGE), context(late).ctx));
    assertEquals(late.requests.length, 7);
    assertEquals(late.requests[6].toolChoice, 'none');
    assertEquals(late.requests[6].messages.at(-1)?.parts, [{ type: 'text', text: CARD_NOT_MADE }]);

    // After four lookups one is left, which the card is made with.
    const lastLookup = new FakeModel(
      ...['c1', 'c2', 'c3', 'c4'].map(search),
      [{ type: 'text', text: '[[happy]] Here is the card.' }],
      [{ type: 'text', text: 'Sorry, I could not make it.' }],
    );
    await events(await handleChatRequest(ask(MESSAGE), context(lastLookup).ctx));
    assertEquals(lastLookup.requests[5].toolChoice, 'auto');
  },
);

Deno.test('asks only once more when Bite still calls a tool', async () => {
  const search = (id: string) => [
    { type: 'toolCall' as const, id, name: 'search_exercises', args: { queries: ['press'] } },
  ];
  const model = new FakeModel(...['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8'].map(search));
  const { ctx } = context(model);

  await events(await handleChatRequest(ask(MESSAGE), ctx));

  assertEquals(model.requests.length, 7);
});

Deno.test('keeps a message within what a message may hold', () => {
  const call = { type: 'toolCall' as const, name: 'get_meal_log', args: { day: '2026-10-01' } };
  const big = { type: 'toolResult' as const, name: 'get_meal_log', result: 'x'.repeat(70_000) };
  const small = { type: 'toolResult' as const, name: 'get_meal_log', result: [] };

  assertEquals(content([call, small], 'Hi').length, 3);
  assertEquals(content([call, big], 'Hi')[1], { ...big, result: { omitted: true } });
  assertEquals(content(Array(60).fill(call), 'Hi').length, 50);
});

Deno.test('keeps what came of a message, and says why it ended', () => {
  const answer = { said: false, stopped: false, finish: 'stop' as const };
  const asked = { refused: false, asked: true };
  const notAsked = { failure: 'unavailable' as const, refused: false, asked: false };
  const refused = { failure: 'limit_reached' as const, refused: true, asked: false };

  assertEquals(ending(asked, { ...answer, said: true }), {
    keep: 'turn',
    interrupted: undefined,
    reason: undefined,
  });
  assertEquals(ending(asked, { ...answer, said: true, finish: 'length' }).keep, 'turn');
  assertEquals(ending({ ...refused, asked: true }, { ...answer, said: true }), {
    keep: 'turn',
    interrupted: 'refused',
    reason: 'limit_reached',
  });
  assertEquals(ending(asked, { ...answer, said: true, stopped: true }), {
    keep: 'turn',
    interrupted: 'stopped',
    reason: undefined,
  });
  // Without text: the question once the model was asked, else nothing.
  assertEquals(ending(asked, { ...answer, finish: 'stop' }), {
    keep: 'question',
    reason: 'unavailable',
  });
  assertEquals(ending(asked, { ...answer, finish: 'blocked' }), {
    keep: 'nothing',
    reason: 'blocked',
  });
  assertEquals(ending(notAsked, answer), {
    keep: 'nothing',
    reason: 'unavailable',
  });
  assertEquals(ending(refused, answer), {
    keep: 'nothing',
    reason: 'limit_reached',
  });
});

Deno.test('shows a proposed change as a card, and keeps it with the answer', async () => {
  const to = { calories: 2100, proteinG: 150, carbsG: 210, fatG: 70 };
  const model = new FakeModel(
    [{ type: 'toolCall', id: 'c1', name: 'propose_targets_change', args: to }],
    [{ type: 'text', text: '[[happy]] Here is what I would change.' }],
  );
  const { ctx, inserted } = context(model, {
    propose_coach_change: 42,
    my_nutrition_targets: { calories: 1900, protein_g: 130, carbs_g: 200, fat_g: 60 },
  });

  const answer = await events(await handleChatRequest(ask(MESSAGE), ctx));

  const proposal = {
    kind: 'targets' as const,
    id: 42,
    from: { calories: 1900, proteinG: 130, carbsG: 200, fatG: 60 },
    to,
  };
  assertEquals(
    answer.filter((e) => e.event === 'proposal'),
    [{ event: 'proposal', proposal }],
  );
  // The message keeps the card in its lookup's result, to show it when the chat is read back.
  const content = inserted[1].rows[1].content as { type: string; result?: unknown }[];
  assertEquals(content.find((part) => part.type === 'toolResult')?.result, { proposal });
});

Deno.test('keeps a proposed change though the model said nothing after it', async () => {
  const to = { calories: 2100, proteinG: 150, carbsG: 210, fatG: 70 };
  const model = new FakeModel(
    [{ type: 'toolCall', id: 'c1', name: 'propose_targets_change', args: to }],
    [],
  );
  const { ctx, inserted } = context(model, { propose_coach_change: 42 });

  const answer = await events(await handleChatRequest(ask(MESSAGE), ctx));

  assertEquals(answer.at(-1), { event: 'done', threadId: 100, messageId: 102 });
  assertEquals(inserted[1].rows.length, 2);
});

Deno.test(
  'tells Bite once when it speaks of a card it did not make, which it then makes',
  async () => {
    const to = { calories: 2100, proteinG: 150, carbsG: 210, fatG: 70 };
    const model = new FakeModel(
      [{ type: 'text', text: "[[happy]] I've proposed new targets." }],
      [{ type: 'toolCall', id: 'c1', name: 'propose_targets_change', args: to }],
      [{ type: 'text', text: '[[happy]] Here it is.' }],
    );
    const { ctx } = context(model, { propose_coach_change: 42 });

    const answer = await events(await handleChatRequest(ask(MESSAGE), ctx));

    assertEquals(model.requests[1].messages.slice(-2), [
      { role: 'model', parts: [{ type: 'text', text: "[[happy]] I've proposed new targets." }] },
      {
        role: 'user',
        parts: [{ type: 'text', text: CARD_MISSING }],
      },
    ]);
    assertEquals(answer.filter((e) => e.event === 'proposal').length, 1);
    assertEquals(model.requests.length, 3);
  },
);

Deno.test('tells Bite of a missing card only once, and not when it made one', async () => {
  const twice = new FakeModel(
    [{ type: 'text', text: '[[happy]] Here is the card.' }],
    [{ type: 'text', text: '[[happy]] Tap the card.' }],
  );
  await events(await handleChatRequest(ask(MESSAGE), context(twice).ctx));
  assertEquals(twice.requests.length, 2);

  const to = { calories: 2100, proteinG: 150, carbsG: 210, fatG: 70 };
  const made = new FakeModel(
    [{ type: 'toolCall', id: 'c1', name: 'propose_targets_change', args: to }],
    [{ type: 'text', text: '[[happy]] Here is the card.' }],
  );
  await events(
    await handleChatRequest(ask(MESSAGE), context(made, { propose_coach_change: 42 }).ctx),
  );
  assertEquals(made.requests.length, 2);
});

/** A profile the snapshot reads whole. */
const PROFILE = {
  birth_year: 1996,
  sex: 'female',
  height_cm: 165,
  weight_unit: 'kg',
  training_days: [1, 4],
  session_minutes: 45,
};

const SAVE_NOTE = {
  type: 'toolCall' as const,
  id: 'c1',
  name: 'save_note',
  args: { category: 'allergy', text: 'Allergic to kiwi' },
};

Deno.test('shows a note Bite kept, and names the answer it came from', async () => {
  const model = new FakeModel(
    [SAVE_NOTE],
    [{ type: 'text', text: "[[happy]] Got it, I'll keep that in mind." }],
  );
  const { ctx, updated } = context(
    model,
    {},
    { profiles: [{ ...PROFILE, coach_saves_notes: true }] },
  );

  const answer = await events(await handleChatRequest(ask(MESSAGE), ctx));

  const shown = answer.find((e) => e.event === 'note') as Extract<ChatEvent, { event: 'note' }>;
  assertEquals(
    [shown.note.id, shown.note.action, shown.note.text],
    [101, 'saved', 'Allergic to kiwi'],
  );
  const done = answer.at(-1) as Extract<ChatEvent, { event: 'done' }>;
  assertEquals(updated, [{ table: 'coach_notes', values: { message_id: done.messageId } }]);
});

Deno.test('still tells Bite of a card it spoke of, though it kept a note', async () => {
  const model = new FakeModel(
    [SAVE_NOTE],
    [{ type: 'text', text: "[[happy]] Here's a card for your lunch." }],
    [{ type: 'text', text: 'Sorry, I could not make it.' }],
  );
  const { ctx } = context(model, {}, { profiles: [{ ...PROFILE, coach_saves_notes: true }] });

  await events(await handleChatRequest(ask(MESSAGE), ctx));

  assertEquals(model.requests[2].messages.at(-1), {
    role: 'user',
    parts: [{ type: 'text', text: CARD_MISSING }],
  });
});

Deno.test('tells Bite that what it said with its lookups is shown already', async () => {
  const model = new FakeModel(
    [{ type: 'text', text: '[[happy]] Noted.' }, SAVE_NOTE],
    [{ type: 'text', text: 'Anything else?' }],
  );
  const { ctx } = context(model, {}, { profiles: [{ ...PROFILE, coach_saves_notes: true }] });

  await events(await handleChatRequest(ask(MESSAGE), ctx));

  assertEquals(model.requests[1].messages.at(-1)?.parts.at(-1), {
    type: 'text',
    text: SAID_ALREADY,
  });
});

Deno.test('tells Bite beside the results that a note asked about is not kept yet', async () => {
  const model = new FakeModel([SAVE_NOTE], [{ type: 'text', text: '[[happy]] Got it.' }]);
  const { ctx } = context(model, {}, { profiles: [{ ...PROFILE, coach_saves_notes: false }] });

  await events(await handleChatRequest(ask(MESSAGE), ctx));

  assertEquals(model.requests[1].messages.at(-1)?.parts.at(-1), {
    type: 'text',
    text: NOTE_ASKED,
  });
});

Deno.test('removes a note asked about when its answer cannot be saved', async () => {
  const model = new FakeModel([SAVE_NOTE], [{ type: 'text', text: '[[happy]] Shall I keep it?' }]);
  const { ctx, deleted } = context(
    model,
    {},
    { profiles: [{ ...PROFILE, coach_saves_notes: false }] },
    { deletedThread: 100 },
  );

  const answer = await events(await handleChatRequest(ask(MESSAGE), ctx));

  assertEquals(answer.at(-1)?.event, 'error');
  assertEquals(deleted.includes('coach_notes 101'), true);
});

Deno.test('tells Bite of the notes it kept earlier, though it said nothing with them', async () => {
  const model = new FakeModel([{ type: 'text', text: '[[happy]] Sure.' }]);
  const note = { id: 9, action: 'asked', category: 'allergy', text: 'Allergic to kiwi' };
  const { ctx } = context(
    model,
    {},
    {
      coach_threads: [{ id: 7 }],
      coach_messages: [
        {
          role: 'bite',
          expression: 'neutral',
          content: [
            { type: 'toolCall', name: 'save_note', args: {} },
            { type: 'toolResult', name: 'save_note', result: { note } },
          ],
        },
      ],
    },
  );

  await events(await handleChatRequest(ask({ ...MESSAGE, threadId: 7 }), ctx));

  assertEquals(model.requests[0].messages[0], {
    role: 'model',
    parts: [
      {
        type: 'text',
        text: '[[neutral]] (Asked the user to save a note, #9, allergy: Allergic to kiwi)',
      },
    ],
  });
});

const TARGETS = { calories: 2100, proteinG: 150, carbsG: 210, fatG: 70 };

Deno.test('keeps a proposal made before a stop among its lookups, with its card', async () => {
  const stops: Row[] = [];
  const model = new FakeModel([
    { type: 'toolCall', id: 'c1', name: 'propose_targets_change', args: TARGETS },
    { type: 'toolCall', id: 'c2', name: 'search_foods', args: { query: 'oats' } },
  ]);
  // The app stops while the proposal is made, before the next lookup.
  const propose = () => {
    stops.push({ request_id: REQUEST });
    return 42;
  };
  const { ctx, inserted } = context(
    model,
    { propose_coach_change: propose },
    { coach_stops: stops },
  );

  const answer = await events(
    await handleChatRequest(ask({ ...MESSAGE, requestId: REQUEST }), ctx),
  );

  assertEquals(answer.at(-1)?.event, 'done');
  const content = inserted[1].rows[1].content as { type: string; result?: unknown }[];
  // The proposal's call and result, without the lookup that never ran.
  assertEquals(
    content.map((part) => part.type),
    ['toolCall', 'toolResult', 'text'],
  );
  assertEquals((content[1].result as { proposal: { id: number } }).proposal.id, 42);
  assertEquals(inserted[1].rows[1].interrupted, 'stopped');
});

Deno.test("keeps a proposal's card when a message is cut to what it may hold", () => {
  const big = { type: 'toolResult' as const, name: 'get_meal_log', result: 'x'.repeat(70_000) };
  const proposal = { kind: 'targets', id: 42, from: null, to: TARGETS };
  const card = {
    type: 'toolResult' as const,
    name: 'propose_targets_change',
    result: { proposal },
  };

  const kept = content([big, card], 'Here it is.');
  assertEquals(kept, [
    { ...big, result: { omitted: true } },
    card,
    { type: 'text', text: 'Here it is.' },
  ]);
  const many = content([...Array(60).fill(big), card], 'Here it is.');
  assertEquals(many.length, 50);
  assertEquals(many.includes(card), true);
});

Deno.test('leaves a card Bite speaks of alone when the thread has an earlier one', async () => {
  const model = new FakeModel([
    { type: 'text', text: '[[happy]] The card above is still waiting.' },
  ]);
  const proposal = { kind: 'targets', id: 42, from: null, to: TARGETS };
  const { ctx } = context(
    model,
    {},
    {
      coach_threads: [{ id: 7 }],
      coach_messages: [
        {
          role: 'bite',
          expression: 'neutral',
          content: [
            { type: 'toolCall', name: 'propose_targets_change', args: TARGETS },
            { type: 'toolResult', name: 'propose_targets_change', result: { proposal } },
          ],
        },
      ],
    },
  );

  await events(await handleChatRequest(ask({ ...MESSAGE, threadId: 7 }), ctx));

  assertEquals(model.requests.length, 1);
});

/** A thread whose earlier answer made a card. */
const WITH_CARD = {
  coach_threads: [{ id: 7 }],
  coach_messages: [
    {
      role: 'bite',
      expression: 'neutral',
      content: [
        { type: 'toolCall', name: 'propose_targets_change', args: TARGETS },
        {
          type: 'toolResult',
          name: 'propose_targets_change',
          result: { proposal: { kind: 'targets', id: 42, from: null, to: TARGETS } },
        },
      ],
    },
  ],
};

Deno.test('tells Bite it made no card once its lookups ran out and one was refused', async () => {
  const search = (id: string) => [
    { type: 'toolCall' as const, id, name: 'search_exercises', args: { queries: ['press'] } },
  ];
  // A proposal the tool refuses, its arguments being incomplete.
  const refused = [
    { type: 'toolCall' as const, id: 'c5', name: 'propose_workout_change', args: {} },
  ];
  const model = new FakeModel(
    ...['c1', 'c2', 'c3', 'c4'].map(search),
    refused,
    [{ type: 'text', text: "[[happy]] I've proposed a new plan." }],
    [{ type: 'text', text: 'Sorry, I could not make it this time.' }],
  );
  const { ctx } = context(model, {}, WITH_CARD);

  await events(await handleChatRequest(ask({ ...MESSAGE, threadId: 7 }), ctx));

  assertEquals(model.requests.at(-1)?.messages.at(-1)?.parts, [
    { type: 'text', text: CARD_NOT_MADE },
  ]);
});

Deno.test('leaves an earlier card Bite speaks of alone once its lookups ran out', async () => {
  const search = (id: string) => [
    { type: 'toolCall' as const, id, name: 'search_exercises', args: { queries: ['press'] } },
  ];
  const model = new FakeModel(...['c1', 'c2', 'c3', 'c4', 'c5'].map(search), [
    { type: 'text', text: '[[happy]] Apply the card above first.' },
  ]);
  const { ctx } = context(model, {}, WITH_CARD);

  await events(await handleChatRequest(ask({ ...MESSAGE, threadId: 7 }), ctx));

  assertEquals(model.requests.length, 6);
});

Deno.test('tells Bite what it proposed earlier, though it said nothing with it', async () => {
  const model = new FakeModel([{ type: 'text', text: '[[happy]] Sure.' }]);
  const proposal = { kind: 'targets', id: 42, from: null, to: TARGETS };
  const { ctx } = context(
    model,
    {},
    {
      coach_threads: [{ id: 7 }],
      coach_messages: [
        {
          role: 'bite',
          expression: 'neutral',
          content: [
            { type: 'toolCall', name: 'propose_targets_change', args: TARGETS },
            { type: 'toolResult', name: 'propose_targets_change', result: { proposal } },
            { type: 'text', text: '' },
          ],
        },
      ],
    },
  );

  await events(await handleChatRequest(ask({ ...MESSAGE, threadId: 7 }), ctx));

  assertEquals(model.requests[0].messages[0], {
    role: 'model',
    parts: [
      {
        type: 'text',
        text: '[[neutral]] (Proposed targets: 2100 kcal, 150 g protein, 210 g carbs, 70 g fat.)',
      },
    ],
  });
});

Deno.test('tells Bite which food log changes it proposed earlier', async () => {
  const model = new FakeModel([{ type: 'text', text: '[[happy]] Sure.' }]);
  const proposal = {
    kind: 'food_log',
    id: 43,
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
  };
  const { ctx } = context(
    model,
    {},
    {
      coach_threads: [{ id: 7 }],
      coach_messages: [
        {
          role: 'bite',
          expression: 'neutral',
          content: [
            {
              type: 'toolResult',
              name: 'propose_food_log_change',
              result: { proposal },
            },
            { type: 'text', text: '' },
          ],
        },
      ],
    },
  );

  await events(await handleChatRequest(ask({ ...MESSAGE, threadId: 7 }), ctx));

  assertEquals(model.requests[0].messages[0].parts[0], {
    type: 'text',
    text: '[[neutral]] (Proposed food log changes: Pizza 300 g, lunch on 2026-10-30 → 300 g, dinner on 2026-10-30; Chocolate bar 50 g, snack on 2026-10-30 → removed.)',
  });
});

Deno.test('tells Bite which note changes it proposed earlier', async () => {
  const model = new FakeModel([{ type: 'text', text: '[[happy]] Sure.' }]);
  const knee = { category: 'injury', text: 'Left knee hurts on squats' };
  const proposals = [
    {
      kind: 'note',
      id: 44,
      from: { ...knee, reviewOn: '2026-11-06' },
      to: { ...knee, text: 'Left knee is a little sore', reviewOn: null },
    },
    { kind: 'note_archive', id: 45, ...knee, reason: 'The knee is fine again' },
  ];
  const { ctx } = context(
    model,
    {},
    {
      coach_threads: [{ id: 7 }],
      coach_messages: [
        {
          role: 'bite',
          expression: 'neutral',
          content: [
            ...proposals.map((proposal, index) => ({
              type: 'toolResult',
              name: index ? 'archive_note' : 'update_note',
              result: { proposal },
            })),
            { type: 'text', text: '' },
          ],
        },
      ],
    },
  );

  await events(await handleChatRequest(ask({ ...MESSAGE, threadId: 7 }), ctx));

  assertEquals(model.requests[0].messages[0].parts[0], {
    type: 'text',
    text: '[[neutral]] (Proposed changing the note "Left knee hurts on squats" (injury, ask again on 2026-11-06) to "Left knee is a little sore" (injury).)\n(Proposed archiving the note "Left knee hurts on squats" (injury): The knee is fine again.)',
  });
});

Deno.test('tells Bite which measurements it proposed earlier', async () => {
  const model = new FakeModel([{ type: 'text', text: '[[happy]] Sure.' }]);
  const proposal = {
    kind: 'measurements',
    id: 46,
    day: '2026-10-30',
    values: [
      { kind: 'waist', value: 82, last: null },
      { kind: 'upper_arm', value: 37, last: null },
    ],
    bodyFat: null,
  };
  const { ctx } = context(
    model,
    {},
    {
      coach_threads: [{ id: 7 }],
      coach_messages: [
        {
          role: 'bite',
          expression: 'neutral',
          content: [
            { type: 'toolResult', name: 'propose_measurements_log', result: { proposal } },
            { type: 'text', text: '' },
          ],
        },
      ],
    },
  );

  await events(await handleChatRequest(ask({ ...MESSAGE, threadId: 7 }), ctx));

  assertEquals(model.requests[0].messages[0].parts[0], {
    type: 'text',
    text: '[[neutral]] (Proposed logging the body measurements on 2026-10-30, in cm and body fat in %: waist 82, upper_arm 37.)',
  });
});

const MEAL_CARD = {
  id: 51,
  day: '2026-10-30',
  meal: 'dinner' as const,
  items: [
    {
      name: 'Chicken breast',
      searchName: 'Chicken breast, grilled',
      grams: 150,
      confidence: 0.8,
      per100: { kcal: 165, proteinG: 31, carbsG: 0, fatG: 3.6 },
      estimated: true,
    },
  ],
};

Deno.test(
  'shows a meal as a card, and keeps it though the model said nothing after it',
  async () => {
    // As the model gives an item, which the tool matches.
    const { estimated: _, ...item } = MEAL_CARD.items[0];
    const model = new FakeModel(
      [
        {
          type: 'toolCall',
          id: 'c1',
          name: 'log_meal_card',
          args: { meal: 'dinner', items: [item] },
        },
      ],
      [],
    );
    const { ctx, inserted } = context(model, { add_coach_meal_card: 51, search_foods: [] });

    const answer = await events(await handleChatRequest(ask(MESSAGE), ctx));

    assertEquals(
      answer.filter((e) => e.event === 'meal_card'),
      [{ event: 'meal_card', mealCard: MEAL_CARD }],
    );
    assertEquals(answer.at(-1), { event: 'done', threadId: 100, messageId: 102 });
    // The message keeps the card in its tool's result, to show it when the chat is read back.
    const content = inserted[1].rows[1].content as { type: string; result?: unknown }[];
    assertEquals(content.find((part) => part.type === 'toolResult')?.result, {
      mealCard: MEAL_CARD,
    });
  },
);

Deno.test('tells Bite of its meal cards earlier, with where they stand', async () => {
  const model = new FakeModel([{ type: 'text', text: '[[happy]] Sure.' }]);
  const stored = (card: typeof MEAL_CARD) => ({
    role: 'bite',
    expression: 'happy',
    content: [
      { type: 'toolResult', name: 'log_meal_card', result: { mealCard: card } },
      { type: 'text', text: 'Looks good.' },
    ],
  });
  const { ctx } = context(
    model,
    {},
    {
      coach_threads: [{ id: 7 }],
      coach_messages: [stored({ ...MEAL_CARD, id: 52 }), stored(MEAL_CARD)],
      coach_meal_cards: [{ id: 51, status: 'logged', kcal: 247.5 }],
    },
  );

  await events(await handleChatRequest(ask({ ...MESSAGE, threadId: 7 }), ctx));

  const card = '(Meal card for dinner on 2026-10-30: Chicken breast 150 g; 248 kcal.';
  assertEquals(
    model.requests[0].messages.slice(0, 2).map((message) => message.parts),
    [
      [{ type: 'text', text: `[[happy]] Looks good.\n${card} Added by the user, 248 kcal.)` }],
      // A card whose state could not be read is told without it.
      [{ type: 'text', text: `[[happy]] Looks good.\n${card})` }],
    ],
  );
});

const PHOTO = { mimeType: 'image/jpeg', data: toBase64(PLAIN_JPEG) };
const PHOTO_MESSAGE = { ...MESSAGE, message: 'Is this enough protein?', photos: [PHOTO, PHOTO] };
const SURE = [{ type: 'text' as const, text: '[[happy]] Sure.' }];

Deno.test('sends photos to the model in their turn, before the message', async () => {
  const model = new FakeModel(
    [{ type: 'toolCall', id: 'c1', name: 'get_records', args: {} }],
    [{ type: 'text', text: '[[happy]] About 40 g.' }],
  );
  const { ctx } = context(model);

  await (await handleChatRequest(ask(PHOTO_MESSAGE), ctx)).text();

  // In every request of the turn, with the snapshot and the tools.
  for (const request of model.requests) {
    const [snapshot, first, second, message] = request.messages[0].parts;
    assertEquals(snapshot.type === 'text' && snapshot.text.startsWith('<snapshot>'), true);
    assertEquals(
      [first, second],
      [
        { type: 'image', mimeType: 'image/jpeg', data: PHOTO.data },
        { type: 'image', mimeType: 'image/jpeg', data: PHOTO.data },
      ],
    );
    assertEquals(message, { type: 'text', text: '<message>\nIs this enough protein?\n</message>' });
  }
  assertEquals(model.requests[0].tools !== undefined, true);
});

Deno.test("keeps the photos in the thread's folder, and names them in the message", async () => {
  const { ctx, inserted, objects } = context(new FakeModel(SURE));

  const answer = await events(await handleChatRequest(ask(PHOTO_MESSAGE), ctx));

  assertEquals(answer.at(-1), { event: 'done', threadId: 100, messageId: 102 });
  const [question] = inserted[1].rows;
  const parts = question.content as Record<string, unknown>[];
  assertEquals(parts.length, 3);
  for (const part of parts.slice(0, 2)) {
    const { path, ...rest } = part as { path: string };
    assertEquals(rest, { type: 'image', mimeType: 'image/jpeg', width: 640, height: 480 });
    assertEquals(/^user-1\/100\/[0-9a-f-]{36}\.jpg$/.test(path), true, path);
    assertEquals(objects.get(path), PLAIN_JPEG);
  }
  assertEquals(parts[0].path !== parts[1].path, true);
  assertEquals(parts[2], { type: 'text', text: 'Is this enough protein?' });
});

Deno.test('takes photos without text, and reads them later as text', async () => {
  const first = context(new FakeModel(SURE));
  const photosOnly = { ...MESSAGE, message: '', photos: [PHOTO] };

  await (await handleChatRequest(ask(photosOnly), first.ctx)).text();

  const [question] = first.inserted[1].rows;
  assertEquals(
    (question.content as { type: string }[]).map((part) => part.type),
    ['image'],
  );
  // The message tags are there, empty, after the photo.
  const sent = first.ctx.model as FakeModel;
  assertEquals(sent.requests[0].messages[0].parts.at(-1), {
    type: 'text',
    text: '<message>\n\n</message>',
  });

  const model = new FakeModel(SURE);
  const later = context(
    model,
    {},
    {
      coach_threads: [{ id: 7 }],
      coach_messages: [
        { role: 'bite', expression: 'happy', content: [{ type: 'text', text: 'Looks good.' }] },
        {
          role: 'user',
          content: [
            { type: 'image', path: 'p/2.jpg' },
            { type: 'text', text: 'And now?' },
          ],
        },
        { role: 'user', content: question.content },
      ],
    },
  );
  await (await handleChatRequest(ask({ ...MESSAGE, threadId: 7 }), later.ctx)).text();

  // Oldest first; no photo goes to the model again.
  assertEquals(model.requests[0].messages.slice(0, 3), [
    { role: 'user', parts: [{ type: 'text', text: '(Sent a photo.)' }] },
    { role: 'user', parts: [{ type: 'text', text: '(Sent a photo.)\nAnd now?' }] },
    { role: 'model', parts: [{ type: 'text', text: '[[happy]] Looks good.' }] },
  ]);
  assertEquals(
    model.requests[0].messages
      .flatMap((message) => message.parts)
      .some((part) => part.type === 'image'),
    false,
  );
});

Deno.test('refuses photos it does not take, before anything is asked or kept', async () => {
  const model = new FakeModel();
  const { ctx, inserted, objects } = context(model);
  const photo = (bytes: Uint8Array) => ({ mimeType: 'image/jpeg', data: toBase64(bytes) });
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const withExif = jpeg(SOI, EXIF, JFIF, FRAME, SCAN, EOI);
  // Together just over the photos' limit, within the largest body.
  const large = { mimeType: 'image/jpeg', data: btoa('x'.repeat(1_005_000)) };

  const cases: [unknown, number, Record<string, unknown>][] = [
    [{ photos: [PHOTO, photo(png)] }, 415, { error: 'photo_not_jpeg', photo: 1 }],
    [{ photos: [photo(withExif)] }, 422, { error: 'photo_has_exif', photo: 0 }],
    [{ photos: [large, large, large] }, 413, { error: 'photos_too_large' }],
  ];
  for (const [body, status, error] of cases) {
    const response = await handleChatRequest(ask({ ...MESSAGE, ...(body as object) }), ctx);
    assertEquals([response.status, await response.json()], [status, error]);
  }
  for (const body of [
    { photos: [PHOTO, PHOTO, PHOTO, PHOTO] },
    { photos: [{ ...PHOTO, mimeType: 'image/png' }] },
    { photos: [{ ...PHOTO, data: 'not base64!' }] },
    { message: '  ', photos: [] },
    { message: undefined },
    { localTime: '25:00' },
  ]) {
    const response = await handleChatRequest(ask({ ...MESSAGE, ...body }), ctx);
    assertEquals(response.status, 400, JSON.stringify(body));
  }
  // A body larger than any the app sends is not read as JSON at all.
  const huge = ask(`{"photos": "${'x'.repeat(5_000_000)}"}`);
  const response = await handleChatRequest(huge, ctx);
  assertEquals([response.status, await response.json()], [413, { error: 'too_large' }]);
  assertEquals([model.requests, inserted, objects.size], [[], [], 0]);
});

Deno.test('keeps no photo of a message that is dropped', async () => {
  // Refused before the model was asked.
  const refused = context(new FakeModel(), {
    start_ai_call: {
      allowed: false,
      reason: 'limit_reached',
      call_id: null,
      max_output_tokens: null,
    },
  });
  const answer = await events(await handleChatRequest(ask(PHOTO_MESSAGE), refused.ctx));
  assertEquals(answer.at(-1), { event: 'error', reason: 'limit_reached', dropped: true });
  assertEquals(refused.objects.size, 0);

  // Blocked by the model.
  const blocked = context(new FakeModel({ parts: [], usage: FAKE_USAGE, finish: 'blocked' }));
  await (await handleChatRequest(ask(PHOTO_MESSAGE), blocked.ctx)).text();
  assertEquals([blocked.objects.size, blocked.inserted.length], [0, 1]);
});

Deno.test('keeps the photos of a question Bite gave no answer to', async () => {
  const { ctx, inserted, objects } = context(new FakeModel([]));

  const answer = await events(await handleChatRequest(ask(PHOTO_MESSAGE), ctx));

  assertEquals(answer.at(-1), { event: 'error', reason: 'unavailable' });
  assertEquals(objects.size, 2);
  const parts = inserted[1].rows[0].content as { type: string; path?: string }[];
  assertEquals(
    parts.map((part) => part.type),
    ['image', 'image', 'text'],
  );
  assertEquals(
    parts.slice(0, 2).every((part) => objects.has(part.path!)),
    true,
  );
});

Deno.test('removes the photos again when the message cannot be saved', async () => {
  // The thread was deleted while Bite answered: its folder was queued for removal then.
  const { ctx, objects, removed } = context(
    new FakeModel(SURE),
    {},
    { coach_threads: [{ id: 7 }] },
    { deletedThread: 7 },
  );

  const answer = await events(await handleChatRequest(ask({ ...PHOTO_MESSAGE, threadId: 7 }), ctx));

  assertEquals(answer.at(-1), { event: 'error', reason: 'not_saved' });
  assertEquals([objects.size, removed.length], [0, 2]);
});

Deno.test('saves no message when a photo cannot be kept, and drops the new thread', async () => {
  const { ctx, inserted, objects, removed, threads } = context(
    new FakeModel(SURE),
    {},
    {},
    {
      failingUploads: [1],
    },
  );

  const answer = await events(await handleChatRequest(ask(PHOTO_MESSAGE), ctx));

  assertEquals(answer.at(-1), { event: 'error', reason: 'not_saved', dropped: true });
  assertEquals([objects.size, removed.length], [0, 1]);
  assertEquals(
    inserted.map(({ table }) => table),
    ['coach_threads'],
  );
  assertEquals(threads.size, 0);

  // A question Bite gave no answer to, whose photo cannot be kept either.
  const unanswered = context(new FakeModel([]), {}, {}, { failingUploads: [0] });
  const ended = await events(await handleChatRequest(ask(PHOTO_MESSAGE), unanswered.ctx));
  assertEquals(ended.at(-1), { event: 'error', reason: 'unavailable', dropped: true });
  assertEquals(unanswered.threads.size, 0);
});

Deno.test("tells Bite the device's local time", async () => {
  const model = new FakeModel(SURE);
  const { ctx } = context(model);

  await (await handleChatRequest(ask({ ...MESSAGE, localTime: '07:45' }), ctx)).text();

  const [snapshot] = model.requests[0].messages[0].parts as { text: string }[];
  assertEquals(snapshot.text.includes('Local time: 07:45'), true);
});

Deno.test("takes a card's meal from the device's local time when the user named none", async () => {
  const { estimated: _, ...item } = MEAL_CARD.items[0];
  const model = new FakeModel(
    [{ type: 'toolCall', id: 'c1', name: 'log_meal_card', args: { items: [item] } }],
    [],
  );
  const { ctx } = context(model, { add_coach_meal_card: 51, search_foods: [] });

  const answer = await events(
    await handleChatRequest(ask({ ...MESSAGE, localTime: '12:40' }), ctx),
  );

  assertEquals(
    answer.filter((e) => e.event === 'meal_card'),
    [{ event: 'meal_card', mealCard: { ...MEAL_CARD, meal: 'lunch' } }],
  );
});

const M4A = m4a(4200);
const VOICE = { mimeType: 'audio/mp4', data: toBase64(M4A) };
const VOICE_MESSAGE = { ...MESSAGE, message: '', voice: VOICE };

Deno.test('hears a voice message in its turn, and keeps it with what was said', async () => {
  const model = new FakeModel(
    SURE,
    // Written down once the answer has begun, as a request of its own feature.
    [{ type: 'text', text: ' Had a chicken rice bowl for lunch. ' }],
  );
  const { ctx, inserted, objects } = context(model);

  const answer = await events(await handleChatRequest(ask(VOICE_MESSAGE), ctx));

  const [chat, written] = model.requests;
  assertEquals(written.task, 'coach_voice');
  assertEquals(written.messages[0].parts, [
    { type: 'audio', mimeType: 'audio/mp4', data: VOICE.data },
  ]);
  assertEquals(chat.task, 'coach_chat');
  assertEquals(chat.messages[0].parts.slice(1), [
    { type: 'audio', mimeType: 'audio/mp4', data: VOICE.data },
    { type: 'text', text: '<message>\n(A voice message, heard above.)\n</message>' },
  ]);
  assertEquals(
    answer.find((event) => event.event === 'transcript'),
    { event: 'transcript', text: 'Had a chicken rice bowl for lunch.' },
  );

  const [voice, said] = inserted[1].rows[0].content as Record<string, unknown>[];
  const { path, ...rest } = voice as { path: string };
  assertEquals(rest, { type: 'audio', mimeType: 'audio/mp4', durationMs: 4200 });
  assertEquals(/^user-1\/100\/[0-9a-f-]{36}\.m4a$/.test(path), true, path);
  assertEquals(objects.get(path), M4A);
  assertEquals(said, { type: 'text', text: 'Had a chicken rice bowl for lunch.' });
});

Deno.test('keeps no placeholder the model wrote for a voice message without words', async () => {
  for (const placeholder of [
    '<noise>',
    '[silence]',
    '(inaudible).',
    '<noise> <noise>',
    '[silence] .',
  ]) {
    const { ctx, inserted } = context(new FakeModel(SURE, [{ type: 'text', text: placeholder }]));

    const answer = await events(await handleChatRequest(ask(VOICE_MESSAGE), ctx));

    assertEquals(
      answer.some((event) => event.event === 'transcript'),
      false,
      placeholder,
    );
    const content = inserted[1].rows[0].content as { type: string }[];
    assertEquals(
      content.map((part) => part.type),
      ['audio'],
      placeholder,
    );
  }
});

Deno.test('keeps what was said beside a placeholder, and words in parentheses', async () => {
  for (const [written, kept] of [
    ['[silence] Thank you.', 'Thank you.'],
    ['(Ja.)', '(Ja.)'],
  ]) {
    const { ctx, inserted } = context(new FakeModel(SURE, [{ type: 'text', text: written }]));

    await events(await handleChatRequest(ask(VOICE_MESSAGE), ctx));

    const content = inserted[1].rows[0].content as { type: string; text?: string }[];
    assertEquals(content.at(-1), { type: 'text', text: kept }, written);
  }
});

Deno.test('keeps a voice message nothing could be written down of, without text', async () => {
  const { ctx, inserted } = context(new FakeModel(SURE, []));

  const answer = await events(await handleChatRequest(ask(VOICE_MESSAGE), ctx));

  assertEquals(
    answer.some((event) => event.event === 'transcript'),
    false,
  );
  const content = inserted[1].rows[0].content as { type: string }[];
  assertEquals(
    content.map((part) => part.type),
    ['audio'],
  );

  // Later turns read that it could not be written down.
  const model = new FakeModel(SURE);
  const later = context(
    model,
    {},
    { coach_threads: [{ id: 7 }], coach_messages: [{ role: 'user', content }] },
  );
  await (await handleChatRequest(ask({ ...MESSAGE, threadId: 7 }), later.ctx)).text();
  assertEquals(model.requests[0].messages[0], {
    role: 'user',
    parts: [{ type: 'text', text: '(Sent a voice message that could not be written down.)' }],
  });
});

Deno.test('keeps a voice message the model blocked writing down, without text', async () => {
  const blocked = { parts: [], usage: FAKE_USAGE, finish: 'blocked' as const };
  const { ctx, inserted } = context(new FakeModel(SURE, blocked));

  const answer = await events(await handleChatRequest(ask(VOICE_MESSAGE), ctx));

  assertEquals(
    answer.some((event) => event.event === 'transcript'),
    false,
  );
  const content = inserted[1].rows[0].content as { type: string }[];
  assertEquals(
    content.map((part) => part.type),
    ['audio'],
  );
});

/** A model that writes down only once `release()` is called, as a slow one would. */
class SlowWriter extends FakeModel {
  #release = () => {};
  readonly #released = new Promise<void>((resolve) => (this.#release = resolve));

  release() {
    this.#release();
  }

  override async generate(request: ModelRequest) {
    await this.#released;
    return super.generate(request);
  }
}

Deno.test('keeps the worker alive while a voice message is written down', async () => {
  const model = new SlowWriter(SURE, [{ type: 'text', text: 'Had a chicken rice bowl.' }]);
  const { ctx, inserted } = context(model);
  const kept: Promise<unknown>[] = [];
  const runtime = globalThis as { EdgeRuntime?: { waitUntil(work: Promise<unknown>): void } };
  runtime.EdgeRuntime = { waitUntil: (work) => void kept.push(work) };
  try {
    const answered = handleChatRequest(ask(VOICE_MESSAGE), ctx).then(events);
    await new Promise((resolve) => setTimeout(resolve, 10));
    model.release();
    await answered;
    // The app may close the stream meanwhile: the worker waits for what is written down.
    assertEquals((await Promise.all(kept)).includes('Had a chicken rice bowl.'), true);
    assertEquals(inserted[1].rows.length, 2);
  } finally {
    delete runtime.EdgeRuntime;
    model.release();
  }
});

Deno.test('writes down no voice message whose answer is refused or kept nowhere', async () => {
  // The budget refuses the answer: nothing is written down.
  const refused = context(new FakeModel(), {
    start_ai_call: {
      allowed: false,
      reason: 'limit_reached',
      call_id: null,
      max_output_tokens: null,
    },
  });
  const answer = await events(await handleChatRequest(ask(VOICE_MESSAGE), refused.ctx));
  assertEquals(answer.at(-1), { event: 'error', reason: 'limit_reached', dropped: true });
  assertEquals(refused.objects.size, 0);

  // The model blocks the answer: the app is told without waiting for what is written down, which
  // comes after the answer ended, and is sent nowhere.
  const writer = new SlowWriter({ parts: [], usage: FAKE_USAGE, finish: 'blocked' }, [
    { type: 'text', text: 'Hi.' },
  ]);
  const blocked = context(writer);
  const kept: Promise<unknown>[] = [];
  const runtime = globalThis as { EdgeRuntime?: { waitUntil(work: Promise<unknown>): void } };
  runtime.EdgeRuntime = { waitUntil: (work) => void kept.push(work) };
  try {
    const ended = await events(await handleChatRequest(ask(VOICE_MESSAGE), blocked.ctx));
    assertEquals(ended.at(-1), { event: 'error', reason: 'blocked', dropped: true });
    assertEquals(blocked.objects.size, 0);
    writer.release();
    assertEquals((await Promise.all(kept)).includes('Hi.'), true);
  } finally {
    delete runtime.EdgeRuntime;
    writer.release();
  }
});

Deno.test(
  'refuses a voice message it does not take, before anything is asked or kept',
  async () => {
    const model = new FakeModel();
    const { ctx, inserted, objects } = context(model);
    const refusal = async (body: unknown) => {
      const response = await handleChatRequest(ask(body), ctx);
      return [response.status, (await response.json()).error];
    };

    assertEquals(
      await refusal({ ...VOICE_MESSAGE, voice: { ...VOICE, data: toBase64(PLAIN_JPEG) } }),
      [415, 'voice_not_m4a'],
    );
    const large = new Uint8Array(1_000_001);
    large.set(M4A);
    assertEquals(await refusal({ ...VOICE_MESSAGE, voice: { ...VOICE, data: toBase64(large) } }), [
      413,
      'voice_too_large',
    ]);
    // Its length is read from the file, not taken from the app.
    assertEquals(
      await refusal({
        ...VOICE_MESSAGE,
        voice: { ...VOICE, data: toBase64(m4a(61_001)), durationMs: 4200 },
      }),
      [413, 'voice_too_long'],
    );
    assertEquals(
      await refusal({ ...VOICE_MESSAGE, voice: { ...VOICE, data: toBase64(M4A.subarray(0, 16)) } }),
      [415, 'voice_not_m4a'],
    );
    // Nor from its header alone: a file that weighs more than its length bears holds more.
    assertEquals(
      await refusal({ ...VOICE_MESSAGE, voice: { ...VOICE, data: toBase64(m4a(1000, 60_000)) } }),
      [413, 'voice_too_long'],
    );
    // A voice message goes alone.
    assertEquals(await refusal({ ...VOICE_MESSAGE, message: 'And this?' }), [
      400,
      'invalid_request',
    ]);
    assertEquals(model.requests.length, 0);
    assertEquals(inserted.length, 0);
    assertEquals(objects.size, 0);
  },
);

Deno.test('reads an earlier voice message as what was said in it', async () => {
  const model = new FakeModel(SURE);
  const { ctx } = context(
    model,
    {},
    {
      coach_threads: [{ id: 7 }],
      coach_messages: [
        {
          role: 'user',
          content: [
            { type: 'audio', path: 'p/1.m4a', mimeType: 'audio/mp4', durationMs: 4200 },
            { type: 'text', text: 'Had a chicken rice bowl.' },
          ],
        },
      ],
    },
  );

  await (await handleChatRequest(ask({ ...MESSAGE, threadId: 7 }), ctx)).text();

  assertEquals(model.requests[0].messages[0], {
    role: 'user',
    parts: [
      { type: 'text', text: '(Sent a voice message, which said:)\nHad a chicken rice bowl.' },
    ],
  });
});

Deno.test('logs a meal from photos as a card, and reads both back later', async () => {
  const { estimated: _, ...item } = MEAL_CARD.items[0];
  const model = new FakeModel(
    [
      {
        type: 'toolCall',
        id: 'c1',
        name: 'log_meal_card',
        args: { meal: 'dinner', items: [item] },
      },
    ],
    [{ type: 'text', text: '[[happy]] Looks good.' }],
  );
  const first = context(model, { add_coach_meal_card: 51, search_foods: [] });

  const answer = await events(await handleChatRequest(ask(PHOTO_MESSAGE), first.ctx));

  // The photos go to the model in the turn whose card it gives.
  const parts = model.requests[0].messages[0].parts;
  assertEquals(parts.filter((part) => part.type === 'image').length, 2);
  assertEquals(
    answer.filter((e) => e.event === 'meal_card'),
    [{ event: 'meal_card', mealCard: MEAL_CARD }],
  );
  assertEquals(answer.at(-1), { event: 'done', threadId: 100, messageId: 102 });
  const [question, reply] = first.inserted[1].rows;
  assertEquals(
    (question.content as { type: string }[]).map((part) => part.type),
    ['image', 'image', 'text'],
  );
  assertEquals(first.objects.size, 2);

  const later = new FakeModel(SURE);
  const { ctx } = context(
    later,
    {},
    {
      coach_threads: [{ id: 7 }],
      // Newest first, as read.
      coach_messages: [
        { role: 'bite', expression: 'happy', content: reply.content },
        { role: 'user', content: question.content },
      ],
      coach_meal_cards: [{ id: 51, status: 'logged', kcal: 247.5 }],
    },
  );
  await (await handleChatRequest(ask({ ...MESSAGE, threadId: 7 }), ctx)).text();

  assertEquals(later.requests[0].messages.slice(0, 2), [
    {
      role: 'user',
      parts: [{ type: 'text', text: '(Sent 2 photos.)\nIs this enough protein?' }],
    },
    {
      role: 'model',
      parts: [
        {
          type: 'text',
          text:
            '[[happy]] Looks good.\n(Meal card for dinner on 2026-10-30: Chicken breast 150 g; ' +
            '248 kcal. Added by the user, 248 kcal.)',
        },
      ],
    },
  ]);
});

Deno.test(
  'asks Bite once more when it writes a tool call as text, and never shows it',
  async () => {
    const model = new FakeModel(
      {
        parts: [
          { type: 'text', text: '[[happy]] I made the card! <ca' },
          { type: 'text', text: 'll:default_api:log_meal_card{items:[]}>' },
        ],
        usage: FAKE_USAGE,
        finish: 'other',
      },
      [{ type: 'text', text: 'Tap Add to log it.' }],
    );
    // A thread whose earlier answer made a card, after which Bite is not told of a missing one.
    const { ctx, inserted } = context(model, {}, WITH_CARD);

    const answer = await events(await handleChatRequest(ask({ ...MESSAGE, threadId: 7 }), ctx));

    assertEquals(model.requests.length, 2);
    assertEquals(model.requests[1].messages.slice(-2), [
      { role: 'model', parts: [{ type: 'text', text: '[[happy]] I made the card! ' }] },
      { role: 'user', parts: [{ type: 'text', text: CALL_AS_TEXT }] },
    ]);
    const shown = answer.flatMap((event) => (event.event === 'text' ? [event.text] : []));
    assertEquals(shown.join(''), 'I made the card! Tap Add to log it.');
    assertEquals(inserted.at(-1)!.rows.at(-1)!.content, [
      { type: 'text', text: 'I made the card! Tap Add to log it.' },
    ]);
    assertEquals(answer.at(-1), { event: 'done', threadId: 7, messageId: 101 });
  },
);

Deno.test('asks only once when Bite writes a tool call as text again', async () => {
  const written = [{ type: 'text' as const, text: 'Done <call:default_api:x{}>' }];
  const model = new FakeModel(written, written);

  const answer = await events(await handleChatRequest(ask(MESSAGE), context(model).ctx));

  assertEquals(model.requests.length, 2);
  const shown = answer.flatMap((event) => (event.event === 'text' ? [event.text] : []));
  assertEquals(
    shown.some((text) => text.includes('<call:')),
    false,
  );
});

Deno.test("reads Bite's earlier answer without the tool call it wrote as text", async () => {
  const model = new FakeModel([{ type: 'text', text: '[[happy]] Sure.' }]);
  const { ctx } = context(
    model,
    {},
    {
      coach_threads: [{ id: 7 }],
      coach_messages: [
        {
          role: 'bite',
          expression: 'happy',
          content: [{ type: 'text', text: 'Here is the card. <call:default_api:log_meal_card{}>' }],
        },
        { role: 'user', content: [{ type: 'text', text: 'Why did it say <call:x>?' }] },
      ],
    },
  );

  await events(await handleChatRequest(ask({ ...MESSAGE, threadId: 7 }), ctx));

  // Newest first from the database, oldest first to the model: the user's words are read whole,
  // their tag's bracket made harmless as always.
  assertEquals(model.requests[0].messages.slice(0, 2), [
    { role: 'user', parts: [{ type: 'text', text: 'Why did it say \u2039call:x>?' }] },
    { role: 'model', parts: [{ type: 'text', text: '[[happy]] Here is the card. ' }] },
  ]);
});

Deno.test('asks Bite once more when its answer is only a tool call written as text', async () => {
  const model = new FakeModel(
    [{ type: 'text', text: '<call:default_api:log_meal_card{items:[]}>' }],
    [{ type: 'text', text: '[[happy]] Tap Add to log it.' }],
  );

  const answer = await events(await handleChatRequest(ask(MESSAGE), context(model).ctx));

  // Nothing of the first answer is kept for Bite: the word follows the user's message.
  const [asked, told] = model.requests[1].messages.slice(-2);
  assertEquals(
    [asked.role, told],
    ['user', { role: 'user', parts: [{ type: 'text', text: CALL_AS_TEXT }] }],
  );
  const shown = answer.flatMap((event) => (event.event === 'text' ? [event.text] : []));
  assertEquals(shown.join(''), 'Tap Add to log it.');
});

Deno.test(
  'asks no more when Bite writes a tool call as text once no lookups are left',
  async () => {
    const search = (id: string) => [
      { type: 'toolCall' as const, id, name: 'search_exercises', args: { queries: ['press'] } },
    ];
    const model = new FakeModel(...['c1', 'c2', 'c3', 'c4', 'c5'].map(search), [
      { type: 'text', text: '[[sad]] I found nothing. <call:default_api:x{}>' },
    ]);

    const answer = await events(await handleChatRequest(ask(MESSAGE), context(model).ctx));

    assertEquals(model.requests.length, 6);
    const shown = answer.flatMap((event) => (event.event === 'text' ? [event.text] : []));
    assertEquals(shown.join(''), 'I found nothing. ');
  },
);

const KEY = '3d6f1a2b-8c4e-4f7a-9b1d-2e5c6a7b8c90';

/** A thread whose last question was sent with KEY, answered by `answer` when one is given. */
function keptThread(answer?: Row) {
  return {
    coach_threads: [{ id: 7 }],
    coach_messages: [
      ...(answer
        ? [
            {
              id: 12,
              role: 'bite',
              expression: 'happy',
              interrupted: null,
              ...answer,
            },
          ]
        : []),
      {
        id: 11,
        role: 'user',
        message_key: KEY,
        content: [{ type: 'text', text: 'Log my dinner' }],
      },
    ],
  };
}

Deno.test('gives a message sent again the answer kept for it, without the model', async () => {
  const model = new FakeModel([{ type: 'text', text: '[[happy]] Again.' }]);
  const { ctx, inserted } = context(
    model,
    {},
    keptThread({
      content: [
        { type: 'toolCall', id: 'c1', name: 'log_meal_card', args: {} },
        {
          type: 'toolResult',
          id: 'c1',
          name: 'log_meal_card',
          result: { mealCard: MEAL_CARD },
        },
        { type: 'text', text: 'Tap the card to add it.' },
      ],
    }),
  );

  const response = await handleChatRequest(ask({ ...MESSAGE, threadId: 7, messageKey: KEY }), ctx);

  assertEquals(response.headers.get('content-type'), 'text/event-stream');
  assertEquals(await events(response), [
    { event: 'expression', expression: 'happy' },
    { event: 'meal_card', mealCard: MEAL_CARD },
    { event: 'text', text: 'Tap the card to add it.' },
    { event: 'done', threadId: 7, messageId: 12 },
  ]);
  // Nothing is asked, counted or kept again.
  assertEquals(model.requests.length, 0);
  assertEquals(inserted, []);
});

Deno.test('asks again a message sent again whose answer stopped short, as a new one', async () => {
  const model = new FakeModel([{ type: 'text', text: '[[happy]] Done.' }]);
  const { ctx, inserted, updated } = context(
    model,
    {},
    keptThread({ interrupted: 'failed', content: [{ type: 'text', text: 'Let me' }] }),
  );

  const answer = await events(
    await handleChatRequest(ask({ ...MESSAGE, threadId: 7, messageKey: KEY }), ctx),
  );

  assertEquals(answer.at(-1), { event: 'done', threadId: 7, messageId: 101 });
  assertEquals(model.requests.length, 1);
  // The new question takes the name over, so that its answer is found by it next time.
  assertEquals(updated, [{ table: 'coach_messages', values: { message_key: null } }]);
  assertEquals(inserted[0].rows[0].message_key, KEY);
});

Deno.test('gives back an answer kept cut off at its length limit, as cut off', async () => {
  const model = new FakeModel([{ type: 'text', text: '[[happy]] Again.' }]);
  const { ctx, inserted } = context(
    model,
    {},
    keptThread({ interrupted: 'cut', content: [{ type: 'text', text: 'A long plan' }] }),
  );

  const answer = await events(
    await handleChatRequest(ask({ ...MESSAGE, threadId: 7, messageKey: KEY }), ctx),
  );

  assertEquals(answer.at(-1), { event: 'done', threadId: 7, messageId: 12, interrupted: 'cut' });
  assertEquals(model.requests.length, 0);
  assertEquals(inserted, []);
});

Deno.test('asks again a message sent again that the thread kept unanswered', async () => {
  const model = new FakeModel([{ type: 'text', text: '[[happy]] Done.' }]);
  const { ctx, inserted, updated } = context(model, {}, keptThread());

  await (await handleChatRequest(ask({ ...MESSAGE, threadId: 7, messageKey: KEY }), ctx)).text();

  assertEquals(model.requests.length, 1);
  assertEquals(updated, [{ table: 'coach_messages', values: { message_key: null } }]);
  assertEquals(inserted[0].rows[0].message_key, KEY);
});

Deno.test(
  'gives back the answer of a message asked again, though the first went unanswered',
  async () => {
    const model = new FakeModel([{ type: 'text', text: '[[happy]] Again.' }]);
    const said = (text: string) => [{ type: 'text', text }];
    const { ctx, inserted } = context(
      model,
      {},
      {
        coach_threads: [{ id: 7 }],
        coach_messages: [
          {
            id: 14,
            role: 'bite',
            expression: 'happy',
            interrupted: null,
            content: said('Logged.'),
          },
          { id: 13, role: 'user', message_key: KEY, content: said('Log my dinner') },
          // The question first sent, which gave its name up as it was asked again.
          { id: 11, role: 'user', message_key: null, content: said('Log my dinner') },
        ],
      },
    );

    const answer = await events(
      await handleChatRequest(ask({ ...MESSAGE, threadId: 7, messageKey: KEY }), ctx),
    );

    assertEquals(answer.at(-1), { event: 'done', threadId: 7, messageId: 14 });
    assertEquals(model.requests.length, 0);
    assertEquals(inserted, []);
  },
);

Deno.test('gives back what was said in a voice message with the answer kept for it', async () => {
  const { ctx } = context(
    new FakeModel(),
    {},
    {
      coach_threads: [{ id: 7 }],
      coach_messages: [
        {
          id: 12,
          role: 'bite',
          expression: 'happy',
          interrupted: null,
          content: [{ type: 'text', text: 'Sure.' }],
        },
        {
          id: 11,
          role: 'user',
          message_key: KEY,
          content: [
            { type: 'audio', path: 'user-1/7/a.m4a', mimeType: 'audio/mp4', durationMs: 4200 },
            { type: 'text', text: 'Log my dinner' },
          ],
        },
      ],
    },
  );

  const answer = await events(
    await handleChatRequest(ask({ ...VOICE_MESSAGE, threadId: 7, messageKey: KEY }), ctx),
  );

  assertEquals(answer.slice(0, 2), [
    { event: 'transcript', text: 'Log my dinner' },
    { event: 'expression', expression: 'happy' },
  ]);
});

Deno.test(
  'keeps the name a message was sent with, unless the thread holds it already',
  async () => {
    const named = context(new FakeModel([{ type: 'text', text: '[[happy]] Hi.' }]));
    await (await handleChatRequest(ask({ ...MESSAGE, messageKey: KEY }), named.ctx)).text();
    assertEquals(named.inserted[1].rows[0].message_key, KEY);
    assertEquals(named.inserted[1].rows[1].message_key, undefined);

    // Kept meanwhile by the request it was first sent with, after the thread was read.
    const taken = context(
      new FakeModel([{ type: 'text', text: '[[happy]] Hi.' }]),
      {},
      { coach_threads: [{ id: 7 }] },
      { takenKeys: [KEY] },
    );
    const answer = await events(
      await handleChatRequest(ask({ ...MESSAGE, threadId: 7, messageKey: KEY }), taken.ctx),
    );
    assertEquals(answer.at(-1)?.event, 'done');
    assertEquals(taken.inserted[0].rows[0].message_key, null);

    // Builds that send no name go on as before.
    const none = context(new FakeModel([{ type: 'text', text: '[[happy]] Hi.' }]));
    await (await handleChatRequest(ask(MESSAGE), none.ctx)).text();
    assertEquals(none.inserted[1].rows[0].message_key, null);
  },
);

Deno.test('takes only a message name that is one', async () => {
  const { ctx } = context(new FakeModel());
  const response = await handleChatRequest(ask({ ...MESSAGE, messageKey: 'again' }), ctx);
  assertEquals(response.status, 400);
});

Deno.test('offers the newer cards a build lists, leaving out a name it does not know', async () => {
  const model = new FakeModel(SURE);
  const { ctx } = context(model);

  const answer = await handleChatRequest(ask({ ...MESSAGE, cards: ['weight', 'not_yet'] }), ctx);
  await answer.text();

  assertEquals(answer.status, 200);
  const names = (model.requests[0].tools ?? []).map((tool) => tool.name);
  assertEquals(names.includes('propose_weight_log'), true);
  assertEquals(names.includes('propose_new_workout'), false);
});

import { assertEquals, assertRejects } from '@std/assert';
import { developerApi, geminiSchema, GeminiModel } from './gemini.ts';
import { ModelError, type ModelRequest, type StreamEvent, type Task } from './types.ts';

const CHAT = { model: 'gemini-chat', thinking: 'low' } as const;

/** A Gemini that answers every call with `response`, keeping what it was sent. */
function gemini(response: () => Response) {
  const calls: { url: string; headers: Headers; body: unknown }[] = [];
  const model = new GeminiModel({
    endpoint: developerApi('test-key'),
    models: () => CHAT,
    fetch: (input, init) => {
      calls.push({
        url: String(input),
        headers: new Headers(init?.headers),
        body: JSON.parse(String(init?.body)),
      });
      return Promise.resolve(response());
    },
  });
  return { model, calls };
}

function sse(chunks: string[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
}

const USAGE = {
  promptTokenCount: 120,
  candidatesTokenCount: 30,
  thoughtsTokenCount: 12,
  cachedContentTokenCount: 100,
};

/** What every request asks Gemini to block (ADR 0229), spelled out rather than imported. */
const SAFETY = [
  { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
  { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
  { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
  { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
];

const request: ModelRequest = {
  task: 'coach_chat',
  system: 'You are Bite.',
  messages: [
    {
      role: 'user',
      parts: [
        { type: 'text', text: 'What is on this plate?' },
        { type: 'image', mimeType: 'image/jpeg', data: 'aW1hZ2U=' },
      ],
    },
    {
      role: 'model',
      parts: [
        { type: 'toolCall', id: 'c1', name: 'logMeal', args: { kcal: 500 }, signature: 's1' },
      ],
    },
    { role: 'user', parts: [{ type: 'toolResult', id: 'c1', name: 'logMeal', result: 'saved' }] },
  ],
  tools: [{ name: 'logMeal', description: 'Logs a meal.', parameters: { type: 'object' } }],
  responseSchema: { type: 'object' },
  maxOutputTokens: 400,
};

Deno.test('sends the request in Gemini terms, with the key in a header', async () => {
  const { model, calls } = gemini(() => Response.json({ candidates: [] }));

  await model.generate(request);

  assertEquals(
    calls[0].url,
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-chat:generateContent',
  );
  assertEquals(calls[0].headers.get('x-goog-api-key'), 'test-key');
  assertEquals(calls[0].body, {
    systemInstruction: { parts: [{ text: 'You are Bite.' }] },
    contents: [
      {
        role: 'user',
        parts: [
          { text: 'What is on this plate?' },
          { inlineData: { mimeType: 'image/jpeg', data: 'aW1hZ2U=' } },
        ],
      },
      {
        role: 'model',
        parts: [
          {
            functionCall: { id: 'c1', name: 'logMeal', args: { kcal: 500 } },
            thoughtSignature: 's1',
          },
        ],
      },
      {
        role: 'user',
        parts: [{ functionResponse: { id: 'c1', name: 'logMeal', response: { result: 'saved' } } }],
      },
    ],
    tools: [
      {
        functionDeclarations: [
          {
            name: 'logMeal',
            description: 'Logs a meal.',
            parametersJsonSchema: { type: 'object' },
          },
        ],
      },
    ],
    safetySettings: SAFETY,
    generationConfig: {
      thinkingConfig: { thinkingLevel: 'low' },
      maxOutputTokens: 400,
      responseMimeType: 'application/json',
      responseJsonSchema: { type: 'object' },
    },
  });
});

Deno.test('leaves out what the request does not use', async () => {
  const { model, calls } = gemini(() => Response.json({ candidates: [] }));

  await model.generate({
    task: 'coach_chat',
    messages: [{ role: 'user', parts: [{ type: 'text', text: 'Hi' }] }],
  });

  assertEquals(calls[0].body, {
    contents: [{ role: 'user', parts: [{ text: 'Hi' }] }],
    safetySettings: SAFETY,
    generationConfig: { thinkingConfig: { thinkingLevel: 'low' } },
  });
});

Deno.test('asks Gemini to block harm of a medium probability, for every task', async () => {
  const { model, calls } = gemini(() => Response.json({ candidates: [] }));
  const tasks: Task[] = ['coach_chat', 'coach_voice', 'meal_photo', 'review'];

  for (const task of tasks) await model.generate({ ...request, task });

  for (const call of calls) {
    assertEquals((call.body as { safetySettings?: unknown }).safetySettings, SAFETY);
  }
  assertEquals(calls.length, tasks.length);
});

Deno.test('forbids tool calls when the request does', async () => {
  const { model, calls } = gemini(() => Response.json({ candidates: [] }));

  await model.generate({ ...request, toolChoice: 'none' });

  assertEquals((calls[0].body as { toolConfig?: unknown }).toolConfig, {
    functionCallingConfig: { mode: 'NONE' },
  });
});

Deno.test('reads the answer without the reasoning, and the usage with it', async () => {
  const { model } = gemini(() =>
    Response.json({
      candidates: [
        {
          content: {
            parts: [
              { text: 'Weighing it up…', thought: true },
              { text: 'Pasta, about 600 kcal.', thoughtSignature: 's2' },
              { functionCall: { name: 'logMeal', args: { kcal: 600 } } },
            ],
          },
          finishReason: 'STOP',
        },
      ],
      usageMetadata: USAGE,
      // The version that answered, which the usage leaves for the model asked for.
      modelVersion: 'gemini-chat-001',
    }),
  );

  assertEquals(await model.generate(request), {
    parts: [
      { type: 'text', text: 'Pasta, about 600 kcal.', signature: 's2' },
      { type: 'toolCall', name: 'logMeal', args: { kcal: 600 } },
    ],
    usage: {
      model: 'gemini-chat',
      inputTokens: 120,
      outputTokens: 42,
      thinkingTokens: 12,
      cachedInputTokens: 100,
    },
    finish: 'stop',
  });
});

Deno.test('tells a blocked prompt and a cut-off answer apart from a finished one', async () => {
  const blocked = gemini(() => Response.json({ promptFeedback: { blockReason: 'SAFETY' } }));
  const cut = gemini(() =>
    Response.json({
      candidates: [{ content: { parts: [{ text: 'Pas' }] }, finishReason: 'MAX_TOKENS' }],
    }),
  );

  assertEquals((await blocked.model.generate(request)).finish, 'blocked');
  assertEquals((await cut.model.generate(request)).finish, 'length');
});

Deno.test(
  'gives no parts and a blocked finish for an answer the safety filter cleared',
  async () => {
    const { model } = gemini(() =>
      Response.json({
        candidates: [{ finishReason: 'SAFETY', safetyRatings: [{ blocked: true }] }],
        usageMetadata: { promptTokenCount: 50 },
      }),
    );

    const response = await model.generate(request);

    assertEquals([response.parts, response.finish], [[], 'blocked']);
    // Gemini bills the prompt all the same, which the usage keeps.
    assertEquals(response.usage.inputTokens, 50);
  },
);

Deno.test('streams the text as it comes and ends with the usage of the whole call', async () => {
  const { model, calls } = gemini(() =>
    sse([
      'data: {"candidates":[{"content":{"parts":[{"text":"Hel"}]}}]}\r\n\r\n',
      // An event split across two reads.
      'data: {"candidates":[{"content":{"parts":[{"te',
      'xt":"lo!"}]}}],"usageMetadata":{"promptTokenCount":5}}\r\n\r\n',
      'data: {"candidates":[{"content":{"parts":[{"functionCall":{"name":"logMeal","args":{}}}]},' +
        '"finishReason":"STOP"}],"usageMetadata":' +
        JSON.stringify(USAGE) +
        '}\r\n\r\n',
    ]),
  );

  const events: StreamEvent[] = [];
  for await (const event of model.stream(request)) events.push(event);

  assertEquals(
    calls[0].url,
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-chat:streamGenerateContent?alt=sse',
  );
  assertEquals(events, [
    { type: 'text', text: 'Hel' },
    { type: 'text', text: 'lo!' },
    { type: 'toolCall', name: 'logMeal', args: {} },
    {
      type: 'done',
      usage: {
        model: 'gemini-chat',
        inputTokens: 120,
        outputTokens: 42,
        thinkingTokens: 12,
        cachedInputTokens: 100,
      },
      finish: 'stop',
    },
  ]);
});

Deno.test(
  'reads events split inside a line break, and a last one without a blank line',
  async () => {
    const { model } = gemini(() =>
      sse([
        'data: {"candidates":[{"content":{"parts":[{"text":"One"}]}}]}\r\n\r',
        '\ndata: {"candidates":[{"content":{"parts":[{"text":"Two"}]}}]}\r',
        '\n\r\ndata: {"candidates":[{"content":{"parts":[{"text":"Three"}]},"finishReason":"STOP"}]}',
      ]),
    );

    const texts: string[] = [];
    for await (const event of model.stream(request))
      if (event.type === 'text') texts.push(event.text);

    assertEquals(texts, ['One', 'Two', 'Three']);
  },
);

Deno.test("says the provider's own word for an end that is not a plain stop", async () => {
  const { model } = gemini(() =>
    sse([
      'data: {"candidates":[{"content":{"parts":[{"text":"Done"}]},"finishReason":"MALFORMED_FUNCTION_CALL"}]}\r\n\r\n',
    ]),
  );

  const events: StreamEvent[] = [];
  for await (const event of model.stream(request)) events.push(event);

  const done = events.at(-1);
  assertEquals(done?.type === 'done' && [done.finish, done.reason], [
    'other',
    'MALFORMED_FUNCTION_CALL',
  ]);
});

Deno.test('ends a stream the safety filter stopped as blocked, with its reason', async () => {
  const { model, calls } = gemini(() =>
    sse([
      'data: {"candidates":[{"content":{"parts":[{"text":"Sure"}]}}]}\r\n\r\n',
      'data: {"candidates":[{"finishReason":"SAFETY"}]}\r\n\r\n',
    ]),
  );

  const events: StreamEvent[] = [];
  for await (const event of model.stream(request)) events.push(event);

  assertEquals((calls[0].body as { safetySettings?: unknown }).safetySettings, SAFETY);
  assertEquals(events[0], { type: 'text', text: 'Sure' });
  const done = events.at(-1);
  assertEquals(done?.type === 'done' && [done.finish, done.reason], ['blocked', 'SAFETY']);
});

Deno.test('says why a prompt was blocked, which no answer gives', async () => {
  const { model } = gemini(() =>
    sse(['data: {"promptFeedback":{"blockReason":"PROHIBITED_CONTENT"}}\r\n\r\n']),
  );

  const events: StreamEvent[] = [];
  for await (const event of model.stream(request)) events.push(event);

  const done = events.at(-1);
  assertEquals(done?.type === 'done' && [done.finish, done.reason], [
    'blocked',
    'PROHIBITED_CONTENT',
  ]);
});

Deno.test('throws a billed model error when a stream ends before its answer did', async () => {
  const { model } = gemini(() =>
    sse(['data: {"candidates":[{"content":{"parts":[{"text":"Pas"}]}}]}\r\n\r\n']),
  );

  const error = await assertRejects(async () => {
    for await (const _ of model.stream(request));
  }, ModelError);
  assertEquals([error.retryable, error.billed], [true, true]);
});

Deno.test('throws the error a stream reports after it began, as billed', async () => {
  const { model } = gemini(() =>
    sse([
      'data: {"candidates":[{"content":{"parts":[{"text":"Pas"}]}}]}\r\n\r\n',
      'data: {"error":{"code":503,"message":"Overloaded"}}\r\n\r\n',
    ]),
  );

  const error = await assertRejects(async () => {
    for await (const _ of model.stream(request));
  }, ModelError);
  assertEquals(
    [error.status, error.retryable, error.billed, error.message],
    [503, true, true, 'Gemini: 503 Overloaded'],
  );
});

Deno.test('throws a retryable model error when the stream breaks off, as billed', async () => {
  const encoder = new TextEncoder();
  const { model } = gemini(() => {
    // One event, then the connection drops before the next.
    let pulls = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (pulls++ > 0) return controller.error(new Error('connection reset'));
        controller.enqueue(
          encoder.encode(
            'data: {"candidates":[{"content":{"parts":[{"text":"Pas"}]}}],' +
              '"usageMetadata":{"promptTokenCount":120,"candidatesTokenCount":8}}\r\n\r\n',
          ),
        );
      },
    });
    return new Response(body);
  });

  const error = await assertRejects(async () => {
    for await (const _ of model.stream(request));
  }, ModelError);
  assertEquals(
    [error.retryable, error.billed, error.message],
    [true, true, 'Gemini: the stream broke off: connection reset'],
  );
});

Deno.test('throws a retryable model error when a whole answer breaks off', async () => {
  const { model } = gemini(() => new Response('{"candidates":[{"content":'));

  const error = await assertRejects(() => model.generate(request), ModelError);
  assertEquals([error.status, error.retryable], [503, true]);
});

Deno.test('stops the request when the stream is left before its end', async () => {
  let cancelled = false;
  const encoder = new TextEncoder();
  const { model } = gemini(
    () =>
      new Response(
        new ReadableStream<Uint8Array>({
          pull(controller) {
            controller.enqueue(
              encoder.encode(
                'data: {"candidates":[{"content":{"parts":[{"text":"Pas"}]}}]}\r\n\r\n',
              ),
            );
          },
          cancel() {
            cancelled = true;
          },
        }),
      ),
  );

  for await (const _ of model.stream(request)) break;

  assertEquals(cancelled, true);
});

Deno.test('counts what a request sends, its response schema included', async () => {
  const { model, calls } = gemini(() => Response.json({ totalTokens: 321 }));

  assertEquals(await model.countTokens(request), 321);
  assertEquals(
    calls[0].url,
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-chat:countTokens',
  );
  const body = calls[0].body as { generateContentRequest: Record<string, unknown> };
  assertEquals(body.generateContentRequest.model, 'models/gemini-chat');
  // With the response schema, which the request sends too.
  assertEquals(
    (body.generateContentRequest.generationConfig as Record<string, unknown>).responseJsonSchema,
    { type: 'object' },
  );
  assertEquals((body.generateContentRequest.contents as unknown[]).length, 3);
});

Deno.test('throws a model error, retryable for limits and outages only', async () => {
  const limited = gemini(() =>
    Response.json({ error: { message: 'Quota exceeded' } }, { status: 429 }),
  );
  const wrong = gemini(() => Response.json({ error: { message: 'Bad schema' } }, { status: 400 }));

  const limit = await assertRejects(() => limited.model.generate(request), ModelError);
  assertEquals(
    [limit.status, limit.retryable, limit.message],
    [429, true, 'Gemini: 429 Quota exceeded'],
  );
  const bad = await assertRejects(
    () => wrong.model.stream(request)[Symbol.asyncIterator]().next(),
    ModelError,
  );
  assertEquals([bad.status, bad.retryable], [400, false]);
});

Deno.test('sends a response schema as Gemini takes it, its string limits told in words', () => {
  assertEquals(
    geminiSchema({
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: {
        grams: { type: 'number', exclusiveMinimum: 0, maximum: 5000 },
        items: {
          type: 'array',
          maxItems: 3,
          items: {
            type: 'object',
            properties: { name: { type: 'string', maxLength: 50, default: '' } },
          },
        },
        note: { type: 'string', description: 'A note.', maxLength: 200 },
      },
      required: ['grams'],
      additionalProperties: false,
    }),
    {
      type: 'object',
      properties: {
        grams: { type: 'number', minimum: 0, maximum: 5000 },
        items: {
          type: 'array',
          maxItems: 3,
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', maxLength: 50, description: 'At most 50 characters.' },
            },
          },
        },
        note: { type: 'string', description: 'A note. At most 200 characters.', maxLength: 200 },
      },
      required: ['grams'],
      additionalProperties: false,
    },
  );
});

/** A Gemini whose answers stop coming: a stream after `sent` chunks, or never a response. */
function stalling(sent: string[] | 'nothing') {
  const encoder = new TextEncoder();
  const signals: AbortSignal[] = [];
  const model = new GeminiModel({
    endpoint: developerApi('test-key'),
    models: () => CHAT,
    waits: { firstMs: 20, nextMs: 20, wholeMs: 20 },
    fetch: (_input, init) => {
      signals.push(init!.signal!);
      if (sent === 'nothing') return new Promise(() => {});
      // A body that never ends nor notices the abort, as the worst connection would.
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          for (const chunk of sent) controller.enqueue(encoder.encode(chunk));
        },
      });
      return Promise.resolve(new Response(body));
    },
  });
  return { model, signals };
}

Deno.test(
  'throws a retryable, billed model error when a stream stops coming, and aborts it',
  async () => {
    for (const sent of [
      'nothing',
      [],
      ['data: {"candidates":[{"content":{"parts":[{"text":"Hel"}]}}]}\n\n'],
    ] as const) {
      const { model, signals } = stalling(sent === 'nothing' ? 'nothing' : [...sent]);
      const error = await assertRejects(async () => {
        for await (const _ of model.stream(request));
      }, ModelError);
      assertEquals(
        [error.message, error.status, error.retryable, error.billed],
        ['Gemini: the answer stalled', 504, true, true],
      );
      assertEquals(signals[0]!.aborted, true);
    }
  },
);

Deno.test(
  'stops at once when its signal says so, while nothing comes, and is not tried again',
  async () => {
    const signals: AbortSignal[] = [];
    // Long waits: only the stop can end it.
    const slow = new GeminiModel({
      endpoint: developerApi('test-key'),
      models: () => CHAT,
      waits: { firstMs: 60_000, nextMs: 60_000, wholeMs: 60_000 },
      fetch: (_input, init) => {
        signals.push(init!.signal!);
        return new Promise(() => {});
      },
    });
    const stop = new AbortController();
    const started = Date.now();
    setTimeout(() => stop.abort(), 10);
    const error = await assertRejects(async () => {
      for await (const _ of slow.stream(request, stop.signal));
    }, ModelError);
    assertEquals(
      [error.message, error.status, error.retryable, error.billed],
      ['Gemini: the answer was stopped', 499, false, true],
    );
    assertEquals(signals[0]!.aborted, true);
    assertEquals(Date.now() - started < 1000, true);
  },
);

Deno.test('sends nothing, and bills nothing, when stopped before it began', async () => {
  let fetched = 0;
  const model = new GeminiModel({
    endpoint: developerApi('test-key'),
    models: () => CHAT,
    fetch: () => {
      fetched++;
      return new Promise(() => {});
    },
  });
  const stop = new AbortController();
  stop.abort();
  const error = await assertRejects(async () => {
    for await (const _ of model.stream(request, stop.signal));
  }, ModelError);
  assertEquals([error.status, error.retryable, error.billed, fetched], [499, false, false, 0]);
});

Deno.test(
  "waits for a first part as the model's setting says while its fallback is next",
  async () => {
    const model = new GeminiModel({
      endpoint: developerApi('test-key'),
      // A model with a fallback waits less than the usual wait.
      models: () => ({ ...CHAT, firstPartMs: 20 }),
      waits: { firstMs: 60_000, nextMs: 60_000, wholeMs: 60_000 },
      fetch: () => new Promise(() => {}),
    });
    const started = Date.now();
    const error = await assertRejects(async () => {
      for await (const _ of model.stream({ ...request, fallbackNext: true }));
    }, ModelError);
    assertEquals(error.message, 'Gemini: the answer stalled');
    assertEquals(Date.now() - started < 1000, true);
  },
);

Deno.test('waits the usual time for a first part when no fallback is next', async () => {
  const model = new GeminiModel({
    endpoint: developerApi('test-key'),
    models: () => ({ ...CHAT, firstPartMs: 20 }),
    waits: { firstMs: 200, nextMs: 60_000, wholeMs: 60_000 },
    fetch: () => new Promise(() => {}),
  });
  const started = Date.now();
  await assertRejects(async () => {
    for await (const _ of model.stream(request));
  }, ModelError);
  // The usual 200 ms, not the setting's 20.
  assertEquals(Date.now() - started >= 150, true);
});

Deno.test('throws a stalled model error when a whole answer does not come', async () => {
  const { model, signals } = stalling('nothing');
  const error = await assertRejects(() => model.generate(request), ModelError);
  assertEquals(error.message, 'Gemini: the answer stalled');
  assertEquals(signals[0]!.aborted, true);
});

Deno.test(
  'lets a stream through whose parts come in time, however long it takes in all',
  async () => {
    const encoder = new TextEncoder();
    const parts = [
      'data: {"candidates":[{"content":{"parts":[{"text":"A"}]}}]}\n\n',
      'data: {"candidates":[{"content":{"parts":[{"text":"B"}]}}]}\n\n',
      'data: {"candidates":[{"content":{"parts":[{"text":"C"}]},"finishReason":"STOP"}],' +
        '"usageMetadata":{"promptTokenCount":5}}\n\n',
    ];
    const model = new GeminiModel({
      endpoint: developerApi('test-key'),
      models: () => CHAT,
      waits: { firstMs: 50, nextMs: 30, wholeMs: 50 },
      fetch: () => {
        const body = new ReadableStream<Uint8Array>({
          async start(controller) {
            for (const part of parts) {
              await new Promise((resolve) => setTimeout(resolve, 20));
              controller.enqueue(encoder.encode(part));
            }
            controller.close();
          },
        });
        return Promise.resolve(new Response(body));
      },
    });

    const texts: string[] = [];
    for await (const event of model.stream(request)) {
      if (event.type === 'text') texts.push(event.text);
    }
    assertEquals(texts, ['A', 'B', 'C']);
  },
);

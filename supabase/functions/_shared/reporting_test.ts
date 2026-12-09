import { assertEquals, assertRejects } from '@std/assert';
import type { ErrorEvent } from '@sentry/deno';

import {
  logProblem,
  reported,
  reportError,
  reportProblem,
  scrubEvent,
  sentryOptions,
  toError,
} from './reporting.ts';

Deno.test('keeps of an event only what tells where the code failed, masked', () => {
  const event = {
    type: undefined,
    message: 'Weight 82.5 for anna@example.com was refused',
    user: { id: '6c35f9d4-4f9f-4f63-85c1-45a1ad5ad0df', email: 'anna@example.com' },
    request: { url: 'https://example.com/functions/v1/coach-chat', data: 'I ate 300 g of rice' },
    extra: { meal: 'rice' },
    server_name: 'edge-runtime-7',
    breadcrumbs: [{ message: 'I ate 300 g of rice' }],
    tags: { where: 'Could not log a meal' },
    exception: {
      values: [{ type: 'Error', value: 'Row 6c35f9d4-4f9f-4f63-85c1-45a1ad5ad0df has 300 kcal' }],
    },
  } as unknown as ErrorEvent;

  assertEquals(scrubEvent(event), {
    type: undefined,
    message: 'Weight [n] for [email] was refused',
    tags: { where: 'Could not log a meal' },
    exception: { values: [{ type: 'Error', value: 'Row [id] has [n] kcal' }] },
  } as unknown as ErrorEvent);
});

Deno.test('sends nothing without a DSN, and does not throw', () => {
  reportError('A test', new Error('boom'));
  reportError('A test', { code: '23514', message: 'check violated' });
  reportProblem('A secret is not set');
});

Deno.test(
  "passes a function's answer through, and an error it throws on after reporting",
  async () => {
    const answer = new Response('ok');
    const entry = reported({ fetch: () => Promise.resolve(answer) });
    assertEquals(await entry.fetch(new Request('http://localhost/')), answer);

    const failing = reported({ fetch: () => Promise.reject(new Error('boom')) });
    await assertRejects(
      async () => {
        await failing.fetch(new Request('http://localhost/'));
      },
      Error,
      'boom',
    );
  },
);

Deno.test('reports a thrown error as it is, with its own type and stack', () => {
  const thrown = new TypeError('bad');
  assertEquals(toError(thrown), thrown);
});

Deno.test(
  "makes a database's error an Error from its code and message, without its details",
  () => {
    const made = toError({
      code: '23514',
      message: 'check violated',
      details: 'Failing row (82.5)',
    });
    assertEquals(made.message, '23514: check violated');
    assertEquals(made.message.includes('82.5'), false);
  },
);

Deno.test('logs a problem with its details, and does not throw without a DSN', () => {
  logProblem('A secret is not set');
  logProblem('Apple did not revoke the token', { status: 400 });
});

Deno.test('sets Sentry up only with a DSN, errors only and with no integrations', () => {
  assertEquals(sentryOptions(undefined), null);
  assertEquals(sentryOptions(''), null);
  const options = sentryOptions('https://key@o1.ingest.de.sentry.io/2');
  assertEquals(
    [options?.defaultIntegrations, options?.tracesSampleRate, options?.beforeSend],
    [false, 0, scrubEvent],
  );
  assertEquals(options?.beforeBreadcrumb(), null);
});

Deno.test('leaves an event without a message or exceptions as it is, but for what it drops', () => {
  const event = {
    type: undefined,
    user: { id: 'x' },
    tags: { where: 'A test' },
  } as unknown as ErrorEvent;
  assertEquals(scrubEvent(event), {
    type: undefined,
    message: undefined,
    exception: undefined,
    tags: { where: 'A test' },
  } as unknown as ErrorEvent);
});

Deno.test('makes an Error of whatever else failed', () => {
  assertEquals(toError({ message: 'only a message' }).message, 'only a message');
  assertEquals(toError('a text').message, 'a text');
  assertEquals(toError(undefined).message, 'undefined');
});

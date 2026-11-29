import { assertEquals, assertStringIncludes } from '@std/assert';

import type { Email } from '../_shared/email.ts';
import type { Client } from '../_shared/supabase.ts';
import { handleContactSupport } from './handler.ts';

const USER = '00000000-0000-0000-0000-0000000000a1';

/** A stand-in for the service role client, with the user it reads, and a sender that keeps mail. */
function context({
  user = { email: 'kaan@example.com', is_anonymous: false } as {
    email?: string;
    is_anonymous: boolean;
  },
  allowed = true,
  sends = true,
  readable = true,
} = {}) {
  const sent: Email[] = [];
  const calls: { name: string; args: unknown }[] = [];
  const admin = {
    auth: {
      admin: {
        getUserById: () =>
          Promise.resolve(
            readable
              ? { data: { user: { id: USER, ...user } }, error: null }
              : { data: { user: null }, error: new Error('down') },
          ),
      },
    },
    rpc: (name: string, args: unknown) => {
      calls.push({ name, args });
      const data = name === 'count_contact_message' && allowed ? 7 : null;
      return Promise.resolve({ data, error: null });
    },
  } as unknown as Client;
  const send = (email: Email) => {
    if (!sends) return Promise.reject(new Error('down'));
    sent.push(email);
    return Promise.resolve();
  };
  return { sent, calls, ctx: { admin, send, userId: USER } };
}

const post = (body: Record<string, unknown>) =>
  new Request('http://localhost/contact-support', {
    method: 'POST',
    body: JSON.stringify({ topic: 'idea', message: 'A dark watch face.', locale: 'tr', ...body }),
  });

Deno.test(
  "sends an account's message to support, to be answered at the account's address",
  async () => {
    const { sent, calls, ctx } = context();
    const res = await handleContactSupport(post({ email: 'someone@else.com' }), ctx);
    assertEquals(res.status, 200);
    assertEquals(sent[0]!.replyTo, 'kaan@example.com');
    assertEquals(sent[0]!.subject, '[Idea] A dark watch face.');
    assertStringIncludes(sent[0]!.text, `Account: ${USER}`);
    assertStringIncludes(sent[0]!.text, 'Sent from: the app');
    assertStringIncludes(sent[0]!.text, 'Language: tr');
    assertEquals(calls[0], {
      name: 'count_contact_message',
      args: { p_email: 'kaan@example.com', p_user_id: USER },
    });
  },
);

Deno.test("sends a guest's message, to be answered at the address the guest gives", async () => {
  const { sent, ctx } = context({ user: { is_anonymous: true } });
  const res = await handleContactSupport(post({ email: 'guest@example.com' }), ctx);
  assertEquals(res.status, 200);
  assertEquals(sent[0]!.replyTo, 'guest@example.com');
});

Deno.test('refuses a message not filled in, and a guest without an address', async () => {
  for (const [what, user, body] of [
    ['no message', undefined, { message: ' ' }],
    ['an unknown topic', undefined, { topic: 'spam' }],
    ['a guest without an address', { is_anonymous: true }, {}],
  ] as const) {
    const { sent, ctx } = context(user ? { user } : {});
    const res = await handleContactSupport(post(body), ctx);
    assertEquals(res.status, 400, what);
    assertEquals(await res.json(), { error: 'invalid' }, what);
    assertEquals(sent, [], what);
  }
});

Deno.test('refuses past the limits, and takes back a message that could not be sent', async () => {
  const limited = context({ allowed: false });
  const res = await handleContactSupport(post({}), limited.ctx);
  assertEquals(res.status, 429);
  assertEquals(await res.json(), { error: 'too_many_messages' });

  const down = context({ sends: false });
  const failed = await handleContactSupport(post({}), down.ctx);
  assertEquals(failed.status, 503);
  assertEquals(down.calls[1], { name: 'take_back_contact_message', args: { p_id: 7 } });
});

Deno.test(
  'answers unavailable, sending and counting nothing, when the user cannot be read',
  async () => {
    const { sent, calls, ctx } = context({ readable: false });
    const res = await handleContactSupport(post({}), ctx);
    assertEquals(res.status, 503);
    assertEquals(await res.json(), { error: 'unavailable' });
    assertEquals(sent, []);
    assertEquals(calls, []);
  },
);

// A JPEG's first bytes, as base64, and a PNG's.
const JPEG = btoa('\xff\xd8\xff\xe0rest of the picture');
const PNG = btoa('\x89PNG\r\n\x1a\nrest');

Deno.test('sends a bug report with the details the user saw and its screenshots', async () => {
  const { sent, ctx } = context();
  const details = {
    app: '0.1.0 (42)',
    system: 'iOS 26.1',
    device: 'iPhone 18 Pro Max',
    language: 'tr',
  };
  const res = await handleContactSupport(
    post({
      topic: 'problem',
      message: 'The timer kept running.',
      details,
      screenshots: [JPEG, JPEG],
    }),
    ctx,
  );
  assertEquals(res.status, 200);
  assertEquals(sent[0]!.subject, '[Problem] The timer kept running.');
  assertStringIncludes(sent[0]!.text, 'App: 0.1.0 (42)');
  assertStringIncludes(sent[0]!.text, 'Device: iPhone 18 Pro Max');
  assertEquals(sent[0]!.attachments, [
    { filename: 'screenshot-1.jpg', contentType: 'image/jpeg', content: JPEG },
    { filename: 'screenshot-2.jpg', contentType: 'image/jpeg', content: JPEG },
  ]);
});

Deno.test('refuses details or screenshots it does not know, or more than three', async () => {
  for (const [what, body] of [
    ['an unknown detail', { details: { password: 'x' } }],
    ['a detail too long', { details: { device: 'x'.repeat(101) } }],
    ['details not an object', { details: 'iOS' }],
    ['a screenshot not a JPEG', { screenshots: [JPEG, PNG] }],
    ['four screenshots', { screenshots: [JPEG, JPEG, JPEG, JPEG] }],
    ['a screenshot not in a list', { screenshots: JPEG }],
    ['a screenshot not base64', { screenshots: ['***'] }],
    ['a screenshot base64 only at its start', { screenshots: [JPEG.slice(0, 8) + '!'.repeat(64)] }],
  ] as const) {
    const { sent, ctx } = context();
    const res = await handleContactSupport(post({ topic: 'problem', ...body }), ctx);
    assertEquals(res.status, 400, what);
    assertEquals(sent, [], what);
  }
});

Deno.test(
  'sends a bug report without technical details when the user leaves them out',
  async () => {
    for (const details of [undefined, {}]) {
      const { sent, ctx } = context();
      const res = await handleContactSupport(post({ topic: 'problem', details }), ctx);
      assertEquals(res.status, 200);
      for (const label of ['App:', 'System:', 'Device:', 'App language:']) {
        assertEquals(sent[0]!.text.includes(label), false, label);
      }
    }
  },
);

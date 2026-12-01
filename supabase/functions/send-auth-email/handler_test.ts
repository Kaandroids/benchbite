import { assert, assertEquals, assertStringIncludes } from '@std/assert';
import { Webhook } from 'standardwebhooks';

import type { Email } from '../_shared/email.ts';
import type { Client } from '../_shared/supabase.ts';
import { TOO_MANY_EMAILS } from '../_shared/account_refusals.ts';
import { handleAuthEmail } from './handler.ts';

const A = '00000000-0000-0000-0000-00000000000a';
/** A secret for these tests only, in Auth's form. */
const SECRET = `v1,whsec_${btoa('a test secret of thirty-two bytes')}`;

/** A stand-in for the service role client, which counts the emails, and a sender that keeps them. */
function context({ allowed = true, countFails = false, sendFails = false, failTo = '' } = {}) {
  const sent: Email[] = [];
  const counted: unknown[] = [];
  const admin = {
    rpc: (name: string, args: unknown) => {
      counted.push({ name, args });
      if (name === 'take_back_auth_emails') return Promise.resolve({ data: null, error: null });
      return Promise.resolve(
        countFails
          ? { data: null, error: { message: 'down' } }
          : { data: allowed ? [1, 2] : null, error: null },
      );
    },
  } as unknown as Client;
  const send = (email: Email) => {
    if (sendFails || email.to === failTo) return Promise.reject(new Error('down'));
    sent.push(email);
    return Promise.resolve();
  };
  return { sent, counted, ctx: { admin, send, secret: SECRET } };
}

/** Auth's request for `emailData`, signed as Auth signs it, or with another secret. */
function request(
  emailData: Record<string, unknown>,
  user: Record<string, unknown> = {
    id: A,
    email: 'kaan@example.com',
    user_metadata: { locale: 'de' },
  },
  secret = SECRET,
) {
  const body = JSON.stringify({ user, email_data: emailData });
  const id = 'msg_1';
  const at = new Date();
  const signature = new Webhook(secret.replace('v1,whsec_', '')).sign(id, at, body);
  return new Request('http://localhost/send-auth-email', {
    method: 'POST',
    body,
    headers: {
      'webhook-id': id,
      'webhook-timestamp': String(Math.floor(at.getTime() / 1000)),
      'webhook-signature': signature,
    },
  });
}

const refusal = async (res: Response) =>
  ((await res.json()) as { error?: { http_code: number; message: string } }).error;

Deno.test('sends a sign-up code to the account, in its language', async () => {
  const { sent, counted, ctx } = context();
  const res = await handleAuthEmail(
    request({ email_action_type: 'signup', token: '482913', token_new: '' }),
    ctx,
  );
  assertEquals(res.status, 200);
  assertEquals(await res.json(), {});
  assertEquals(sent.length, 1);
  assertEquals(sent[0]!.to, 'kaan@example.com');
  assertEquals(sent[0]!.subject, '482913 ist dein Benchbite-Code');
  assertEquals(counted, [
    { name: 'count_auth_emails', args: { p_user_id: A, p_addresses: ['kaan@example.com'] } },
  ]);
});

Deno.test('sends a reset code as the password email', async () => {
  const { sent, ctx } = context();
  await handleAuthEmail(
    request({ email_action_type: 'recovery', token: '111111', token_new: '' }),
    ctx,
  );
  assertStringIncludes(sent[0]!.html, 'Setze dein Passwort zurück');
});

Deno.test('sends the code a password is saved with, to the account', async () => {
  const { sent, ctx } = context();
  await handleAuthEmail(
    request({ email_action_type: 'reauthentication', token: '555555', token_new: '' }),
    ctx,
  );
  assertEquals(sent[0]!.to, 'kaan@example.com');
  assertStringIncludes(sent[0]!.html, 'um dein Passwort zu speichern');
});

Deno.test(
  'sends a guest’s new address its code, and both addresses theirs on a secure change',
  async () => {
    const guest = context();
    await handleAuthEmail(
      request(
        { email_action_type: 'email_change', token: '', token_new: '222222' },
        { id: A, email: '', new_email: 'new@example.com', user_metadata: { locale: 'en' } },
      ),
      guest.ctx,
    );
    assertEquals(
      guest.sent.map((email) => [email.to, email.subject]),
      [['new@example.com', '222222 is your Benchbite code']],
    );

    const owner = context();
    await handleAuthEmail(
      request(
        { email_action_type: 'email_change', token: '333333', token_new: '444444' },
        { id: A, email: 'old@example.com', new_email: 'new@example.com', user_metadata: {} },
      ),
      owner.ctx,
    );
    assertEquals(
      owner.sent.map((email) => [email.to, email.subject]),
      [
        ['old@example.com', '333333 is your Benchbite code'],
        ['new@example.com', '444444 is your Benchbite code'],
      ],
    );
  },
);

Deno.test('refuses past the limit, which the app explains, and sends nothing', async () => {
  const { sent, ctx } = context({ allowed: false });
  const res = await handleAuthEmail(
    request({ email_action_type: 'signup', token: '482913', token_new: '' }),
    ctx,
  );
  // Status 200, as Auth would take a 429 as its own failure.
  assertEquals(res.status, 200);
  assertEquals(await refusal(res), { http_code: 429, message: TOO_MANY_EMAILS });
  assertEquals(sent, []);
});

Deno.test('refuses a request not signed with the hook’s secret, unread', async () => {
  const { sent, counted, ctx } = context();
  const forged = request(
    { email_action_type: 'signup', token: '482913', token_new: '' },
    undefined,
    `v1,whsec_${btoa('another secret, of thirty-two b')}`,
  );
  assertEquals((await refusal(await handleAuthEmail(forged, ctx)))?.http_code, 401);
  assertEquals(sent, []);
  assertEquals(counted, []);
});

Deno.test(
  'refuses what the app never asks for, and fails when it cannot count or send',
  async () => {
    const magic = context();
    const res = await handleAuthEmail(
      request({ email_action_type: 'magiclink', token: '1', token_new: '' }),
      magic.ctx,
    );
    assertEquals((await refusal(res))?.http_code, 400);
    assertEquals(magic.sent, []);

    const unsent = context({ sendFails: true });
    await handleAuthEmail(
      request({ email_action_type: 'signup', token: '482913', token_new: '' }),
      unsent.ctx,
    );
    // Counted, then taken back, as it was not sent.
    assertEquals(unsent.counted.at(-1), { name: 'take_back_auth_emails', args: { p_ids: [1, 2] } });

    for (const failing of [context({ countFails: true }), context({ sendFails: true })]) {
      const down = await handleAuthEmail(
        request({ email_action_type: 'signup', token: '482913', token_new: '' }),
        failing.ctx,
      );
      assertEquals((await refusal(down))?.http_code, 500);
    }
  },
);

Deno.test('refuses a request when the secret is not set', async () => {
  const { ctx } = context();
  const res = await handleAuthEmail(
    request({ email_action_type: 'signup', token: '482913', token_new: '' }),
    { ...ctx, secret: undefined },
  );
  assert((await refusal(res))?.http_code === 500);
});

Deno.test('keeps the count when one of two emails went out', async () => {
  const half = context({ failTo: 'new@example.com' });
  const res = await handleAuthEmail(
    request(
      { email_action_type: 'email_change', token: '333333', token_new: '444444' },
      { id: A, email: 'old@example.com', new_email: 'new@example.com', user_metadata: {} },
    ),
    half.ctx,
  );
  assertEquals((await refusal(res))?.http_code, 500);
  assertEquals(
    half.sent.map((email) => email.to),
    ['old@example.com'],
  );
  assertEquals(
    half.counted.some((call) => (call as { name: string }).name === 'take_back_auth_emails'),
    false,
  );
});

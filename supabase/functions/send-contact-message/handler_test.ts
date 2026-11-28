import { assertEquals, assertStringIncludes } from '@std/assert';

import type { Email } from '../_shared/email.ts';
import type { Client } from '../_shared/supabase.ts';
import { handleContactForm } from './handler.ts';

const SITE = 'https://www.benchbite.com';

/** A stand-in for the service role client and Cloudflare, and a sender that keeps what it sends. */
function context({
  allowed = true,
  human = true,
  secret = 'secret' as string | undefined,
  sends = true,
} = {}) {
  const sent: Email[] = [];
  const counted: unknown[] = [];
  const admin = {
    rpc: (name: string, args: unknown) => {
      counted.push({ name, args });
      return Promise.resolve({
        data: name === 'count_contact_message' && allowed ? 42 : null,
        error: null,
      });
    },
  } as unknown as Client;
  const fetcher = (() => Promise.resolve(Response.json({ success: human }))) as typeof fetch;
  const send = (email: Email) => {
    if (!sends) return Promise.reject(new Error('down'));
    sent.push(email);
    return Promise.resolve();
  };
  return { sent, counted, ctx: { admin, send, siteUrl: SITE, turnstileSecret: secret, fetcher } };
}

function form(fields: Record<string, string>) {
  return new Request('http://localhost/send-contact-message', {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      'cf-connecting-ip': '203.0.113.7',
    },
    body: new URLSearchParams({
      locale: 'de',
      topic: 'question',
      email: 'alex@example.com',
      name: 'Alex',
      message: 'Can I move my data from another app?\nThanks!',
      'cf-turnstile-response': 'token',
      ...fields,
    }),
  });
}

Deno.test(
  'sends a message to support, replying to the sender, and opens the page that says so',
  async () => {
    const { sent, counted, ctx } = context();
    const res = await handleContactForm(form({}), ctx);
    assertEquals(res.status, 303);
    assertEquals(res.headers.get('location'), `${SITE}/de/support/sent`);
    assertEquals(sent.length, 1);
    assertEquals(sent[0]!.to, 'support@benchbite.com');
    assertEquals(sent[0]!.replyTo, 'alex@example.com');
    assertEquals(sent[0]!.subject, '[Question] Can I move my data from another app?');
    assertStringIncludes(sent[0]!.text, 'From: Alex <alex@example.com>');
    assertStringIncludes(sent[0]!.text, 'Language: de');
    // Counted by address and by the IP's hash, never the IP itself.
    const args = (counted[0] as { args: Record<string, string> }).args;
    assertEquals(args.p_email, 'alex@example.com');
    assertEquals(args.p_ip_hash.length, 66);
  },
);

Deno.test('escapes the message in the email to support', async () => {
  const { sent, ctx } = context();
  await handleContactForm(form({ message: '<script>alert(1)</script>' }), ctx);
  assertEquals(sent[0]!.html.includes('<script>'), false);
});

Deno.test(
  'sends nothing and says it failed, for a bot, past the limits, or a form not filled in',
  async () => {
    for (const [what, setup, fields] of [
      ['a bot', { human: false }, {}],
      ['past the limits', { allowed: false }, {}],
      ['no message', {}, { message: '   ' }],
      ['a message too long', {}, { message: 'x'.repeat(2001) }],
      ['no address', {}, { email: 'not an address' }],
      ['an unknown topic', {}, { topic: 'spam' }],
      ['no secret set', { secret: '' }, {}],
    ] as const) {
      const { sent, ctx } = context(setup);
      const res = await handleContactForm(form(fields), ctx);
      assertEquals(res.headers.get('location'), `${SITE}/de/support/failed`, what);
      assertEquals(sent, [], what);
    }
  },
);

Deno.test('answers only a form sent by POST', async () => {
  const { ctx } = context();
  const res = await handleContactForm(new Request('http://localhost/send-contact-message'), ctx);
  assertEquals(res.status, 405);
});

Deno.test(
  'takes a full message the browser sent, with \\r\\n breaks or in any script',
  async () => {
    for (const message of [
      // 1,999 characters as the textarea counts them, 2,998 as sent.
      'a\r\n'.repeat(999) + 'a',
      '你'.repeat(2000),
      `Hello\r\n${'a'.repeat(1990)}`,
    ]) {
      const { sent, ctx } = context();
      const res = await handleContactForm(form({ message }), ctx);
      assertEquals(res.headers.get('location'), `${SITE}/de/support/sent`);
      assertEquals(sent[0]!.subject.includes('\r'), false);
    }
  },
);

Deno.test('takes the message back from the count when it cannot be sent', async () => {
  const { counted, ctx } = context({ sends: false });
  const res = await handleContactForm(form({}), ctx);
  assertEquals(res.headers.get('location'), `${SITE}/de/support/failed`);
  assertEquals(counted[1], { name: 'take_back_contact_message', args: { p_id: 42 } });
});

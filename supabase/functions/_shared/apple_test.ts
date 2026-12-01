import { assert, assertEquals } from '@std/assert';

import { type AppleKey, clientSecret, revokeToken, tradeCode } from './apple.ts';

/** A key made for these tests, in the PEM of Apple's .p8 file, and its public half. */
async function testKey(): Promise<{ key: AppleKey; publicKey: CryptoKey }> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  const pem = `-----BEGIN PRIVATE KEY-----\n${btoa(
    String.fromCharCode(...pkcs8),
  )}\n-----END PRIVATE KEY-----\n`;
  return {
    key: { keyId: 'K7C28V42XZ', teamId: 'TEAM123456', privateKey: pem },
    publicKey: pair.publicKey,
  };
}

const part = (text: string) =>
  JSON.parse(atob(text.replace(/-/g, '+').replace(/_/g, '/'))) as Record<string, unknown>;

/** An ID token as Apple writes one, unsigned here, for the subject alone. */
const idToken = (sub: string) =>
  `${btoa(JSON.stringify({ alg: 'RS256' }))}.${btoa(JSON.stringify({ sub }))}.signature`;

/** A stand-in for Apple, which answers each request in turn and keeps them. */
function fakeApple(...answers: (Response | Error)[]) {
  const requests: { url: string; form: URLSearchParams }[] = [];
  const fetcher = ((url: string, init: RequestInit) => {
    requests.push({
      url,
      form: new URLSearchParams(init.body as URLSearchParams),
    });
    const answer = answers.shift()!;
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
  }) as typeof fetch;
  return { fetcher, requests };
}

Deno.test('signs the client secret with the key, for the app, for five minutes', async () => {
  const { key, publicKey } = await testKey();
  const secret = await clientSecret(key, 'com.benchbite.app', 1_800_000_000_000);
  const [header, claims, signature] = secret.split('.');
  assertEquals(part(header!), { alg: 'ES256', kid: 'K7C28V42XZ' });
  assertEquals(part(claims!), {
    iss: 'TEAM123456',
    iat: 1_800_000_000,
    exp: 1_800_000_300,
    aud: 'https://appleid.apple.com',
    sub: 'com.benchbite.app',
  });
  const bytes = Uint8Array.from(atob(signature!.replace(/-/g, '+').replace(/_/g, '/')), (char) =>
    char.charCodeAt(0),
  );
  assert(
    await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      publicKey,
      bytes,
      new TextEncoder().encode(`${header}.${claims}`),
    ),
  );
});

Deno.test('trades the code for the refresh token and the Apple Account it is for', async () => {
  const { key } = await testKey();
  const apple = fakeApple(
    Response.json({
      refresh_token: 'refresh',
      access_token: 'access',
      id_token: idToken('apple-a'),
    }),
  );
  assertEquals(await tradeCode(key, 'com.benchbite.app.dev', 'code-1', apple.fetcher), {
    ok: true,
    refreshToken: 'refresh',
    subject: 'apple-a',
  });
  const { url, form } = apple.requests[0]!;
  assertEquals(url, 'https://appleid.apple.com/auth/token');
  assertEquals(form.get('client_id'), 'com.benchbite.app.dev');
  assertEquals(form.get('code'), 'code-1');
  assertEquals(form.get('grant_type'), 'authorization_code');
  assert(form.get('client_secret')?.split('.').length === 3);
});

Deno.test('tells a code Apple refuses from Apple out of reach', async () => {
  const { key } = await testKey();
  const refused = fakeApple(Response.json({ error: 'invalid_grant' }, { status: 400 }));
  assertEquals(await tradeCode(key, 'com.benchbite.app', 'old', refused.fetcher), {
    ok: false,
    reason: 'refused',
  });
  const down = fakeApple(new Error('offline'), Response.json({}, { status: 500 }));
  assertEquals(await tradeCode(key, 'com.benchbite.app', 'c', down.fetcher), {
    ok: false,
    reason: 'unavailable',
  });
  assertEquals(await tradeCode(key, 'com.benchbite.app', 'c', down.fetcher), {
    ok: false,
    reason: 'unavailable',
  });
});

Deno.test('revokes the refresh token, and says when Apple did not', async () => {
  const { key } = await testKey();
  const apple = fakeApple(new Response(null, { status: 200 }), new Response(null, { status: 400 }));
  assert(await revokeToken(key, 'com.benchbite.app', 'refresh', apple.fetcher));
  const { url, form } = apple.requests[0]!;
  assertEquals(url, 'https://appleid.apple.com/auth/revoke');
  assertEquals(form.get('token'), 'refresh');
  assertEquals(form.get('token_type_hint'), 'refresh_token');
  assertEquals(await revokeToken(key, 'com.benchbite.app', 'refresh', apple.fetcher), false);
});

import { assertEquals } from '@std/assert';

import { appUsersOnly, isAppToken } from './app_user.ts';

const USER = { sub: 'c3f20e39-d6fc-408c-b1f8-536215eea3bb', role: 'authenticated' };

Deno.test("takes the app's own token, a guest's included", () => {
  assertEquals(isAppToken(USER), true);
  assertEquals(isAppToken({ ...USER, is_anonymous: true }), true);
});

Deno.test("refuses an assistant's token, whatever its role says", () => {
  assertEquals(isAppToken({ ...USER, role: 'assistant', client_id: 'a-client' }), false);
  assertEquals(isAppToken({ ...USER, client_id: 'a-client' }), false);
});

Deno.test('refuses other roles and no token', () => {
  assertEquals(isAppToken({ ...USER, role: 'anon' }), false);
  assertEquals(isAppToken({ ...USER, role: 'service_role' }), false);
  assertEquals(isAppToken({ sub: USER.sub }), false);
  assertEquals(isAppToken(null), false);
});

Deno.test('runs the handler only for an app token', async () => {
  let ran = 0;
  const handler = appUsersOnly((_req: Request, _ctx: { jwtClaims: Record<string, unknown> }) => {
    ran++;
    return new Response('ok');
  });
  const req = new Request('http://localhost/', { method: 'POST' });

  const refused = await handler(req, { jwtClaims: { ...USER, role: 'assistant', client_id: 'c' } });
  assertEquals(refused.status, 403);
  assertEquals(await refused.json(), { error: 'app_users_only' });
  assertEquals(ran, 0);

  assertEquals((await handler(req, { jwtClaims: USER })).status, 200);
  assertEquals(ran, 1);
});

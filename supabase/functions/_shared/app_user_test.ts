import { assertEquals, assertNotEquals } from '@std/assert';

import { appUsersOnly, isAppToken, isAssistantToken } from './app_user.ts';

const USER = { sub: 'c3f20e39-d6fc-408c-b1f8-536215eea3bb', role: 'authenticated' };

Deno.test("takes the app's own token, a guest's included", () => {
  assertEquals(isAppToken(USER), true);
  assertEquals(isAppToken({ ...USER, is_anonymous: true }), true);
});

Deno.test("refuses an assistant's token, whatever its role says", () => {
  assertEquals(isAppToken({ ...USER, role: 'assistant', client_id: 'a-client' }), false);
  assertEquals(isAppToken({ ...USER, client_id: 'a-client' }), false);
});

Deno.test("tells an assistant's token by its role and client", () => {
  const assistant = { ...USER, role: 'assistant', client_id: 'a-client' };
  assertEquals(isAssistantToken(assistant), true);
  assertEquals(isAssistantToken({ ...assistant, role: 'authenticated' }), false);
  assertEquals(isAssistantToken({ ...assistant, client_id: undefined }), false);
  assertEquals(isAssistantToken(null), false);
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

/** The functions folder, whose subfolders are the functions. */
const FUNCTIONS = new URL('../', import.meta.url);

/** Functions that take a user's token but are not the app's: the connector's MCP server (#847). */
const NOT_THE_APPS = ['mcp'];

Deno.test("every function that takes a user's token refuses an assistant's", async () => {
  const open: string[] = [];
  let userFunctions = 0;
  for await (const entry of Deno.readDir(FUNCTIONS)) {
    if (!entry.isDirectory || entry.name.startsWith('_') || NOT_THE_APPS.includes(entry.name)) {
      continue;
    }
    // Every function has its index.ts; one without fails here rather than going unchecked.
    const source = await Deno.readTextFile(new URL(`${entry.name}/index.ts`, FUNCTIONS));
    if (!/auth: 'user'/.test(source)) continue;
    userFunctions++;
    if (!source.includes('appUsersOnly(')) open.push(entry.name);
  }

  // The app has user functions, so finding none means the pattern no longer finds them.
  assertNotEquals(userFunctions, 0);
  assertEquals(open, []);
});

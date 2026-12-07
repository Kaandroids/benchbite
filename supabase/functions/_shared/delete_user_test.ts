import { assertEquals } from '@std/assert';

import { deleteUser } from './delete_user.ts';

const USER = '00000000-0000-0000-0000-00000000000a';

/** A service role client whose storage is empty, keeping whether the user was deleted. */
function admin() {
  const calls: string[] = [];
  const client = {
    storage: {
      from: () => ({ list: () => Promise.resolve({ data: [], error: null }) }),
    },
    auth: {
      admin: {
        deleteUser: (id: string) => {
          calls.push(`delete ${id}`);
          return Promise.resolve({ data: {}, error: null });
        },
      },
    },
  };
  return { client: client as never, calls };
}

Deno.test('deleting a user removes their RevenueCat customer first', async () => {
  const { client, calls } = admin();
  const ok = await deleteUser(client, USER, (id) => {
    calls.push(`revenuecat ${id}`);
    return Promise.resolve();
  });
  assertEquals(ok, true);
  assertEquals(calls, [`revenuecat ${USER}`, `delete ${USER}`]);
});

Deno.test('a user stays when their RevenueCat customer could not be removed', async () => {
  const { client, calls } = admin();
  const ok = await deleteUser(client, USER, () =>
    Promise.reject(new Error('RevenueCat answered 503')),
  );
  assertEquals(ok, false);
  assertEquals(calls, []);
});

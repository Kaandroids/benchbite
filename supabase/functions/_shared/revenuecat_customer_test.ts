import { assertEquals, assertRejects } from '@std/assert';

import { deleteUser } from './delete_user.ts';
import { customerRemover } from './revenuecat_customer.ts';

const USER = '00000000-0000-0000-0000-00000000000a';

/** Answers RevenueCat's API with `status`, keeping each request. */
function stubFetch(status: number) {
  const requests: Request[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    requests.push(new Request(input, init));
    return Promise.resolve(new Response('{}', { status }));
  };
  return { requests, restore: () => (globalThis.fetch = original) };
}

Deno.test('a customer is removed through RevenueCat with the secret key', async () => {
  const fetch = stubFetch(200);
  try {
    const remove = customerRemover((name) =>
      name === 'REVENUECAT_SECRET_KEY' ? 'sk_test' : undefined,
    );
    await remove!(USER);
    assertEquals(fetch.requests.length, 1);
    assertEquals(fetch.requests[0].method, 'DELETE');
    assertEquals(fetch.requests[0].url, `https://api.revenuecat.com/v1/subscribers/${USER}`);
    assertEquals(fetch.requests[0].headers.get('authorization'), 'Bearer sk_test');
  } finally {
    fetch.restore();
  }
});

Deno.test('a customer RevenueCat does not know counts as removed, a failure does not', async () => {
  const env = () => 'sk_test';
  let fetch = stubFetch(404);
  try {
    await customerRemover(env)!(USER);
  } finally {
    fetch.restore();
  }
  fetch = stubFetch(503);
  try {
    await assertRejects(() => customerRemover(env)!(USER), Error, 'RevenueCat answered 503');
  } finally {
    fetch.restore();
  }
});

Deno.test('without a key there is nothing to remove', () => {
  assertEquals(
    customerRemover(() => undefined),
    undefined,
  );
});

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

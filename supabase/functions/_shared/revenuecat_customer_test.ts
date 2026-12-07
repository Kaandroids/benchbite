import { assertEquals, assertRejects } from '@std/assert';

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
    const remove = customerRemover('sk_test');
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
  let fetch = stubFetch(404);
  try {
    await customerRemover('sk_test')!(USER);
  } finally {
    fetch.restore();
  }
  fetch = stubFetch(503);
  try {
    await assertRejects(() => customerRemover('sk_test')!(USER), Error, 'RevenueCat answered 503');
  } finally {
    fetch.restore();
  }
});

Deno.test('without a key there is nothing to remove', () => {
  assertEquals(customerRemover(undefined), undefined);
  assertEquals(customerRemover(''), undefined);
});

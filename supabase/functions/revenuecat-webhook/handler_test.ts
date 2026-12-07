import { assertEquals, assertThrows } from '@std/assert';

import type { Client } from '../_shared/supabase.ts';
import { handleRevenueCatEvent, trialOf, userIdsOf } from './handler.ts';
import { billingOf, storePlanOf, type Subscriber } from './revenuecat.ts';

const A = '00000000-0000-0000-0000-00000000000a';
const B = '00000000-0000-0000-0000-00000000000b';
const AUTHORIZATION = 'Bearer a test secret';

/** A customer whose premium entitlement comes from `product`, in a trial or not. */
function subscriber(
  product = 'com.benchbite.app.premium.yearly',
  { trial = false, expires = '2027-12-07T10:00:00Z', grace = null as string | null } = {},
): Subscriber {
  return {
    entitlements: {
      premium: {
        product_identifier: product,
        purchase_date: '2026-12-07T10:00:00Z',
        expires_date: expires,
        grace_period_expires_date: grace,
      },
    },
    subscriptions: {
      [product.split(':')[0]]: { period_type: trial ? 'trial' : 'normal', store: 'app_store' },
    },
  };
}

const NONE: Subscriber = { entitlements: {}, subscriptions: {} };

/** A stand-in for the service role client, which keeps its calls, and RevenueCat's customers. */
function context(
  customers: Record<string, Subscriber> = {},
  { rpcFails = false, fetchFails = false } = {},
) {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const admin = {
    rpc: (name: string, args: Record<string, unknown>) => {
      calls.push({ name, args });
      return Promise.resolve(
        rpcFails ? { data: null, error: { message: 'down' } } : { data: true, error: null },
      );
    },
  } as unknown as Client;
  const fetched: string[] = [];
  const fetchSubscriber = (id: string) => {
    fetched.push(id);
    if (fetchFails) return Promise.reject(new Error('RevenueCat answered 503'));
    return Promise.resolve(customers[id] ?? NONE);
  };
  return { calls, fetched, ctx: { admin, authorization: AUTHORIZATION, fetchSubscriber } };
}

function request(event: Record<string, unknown>, authorization = AUTHORIZATION, method = 'POST') {
  return new Request('http://localhost/revenuecat-webhook', {
    method,
    headers: { authorization },
    body: method === 'POST' ? JSON.stringify({ api_version: '1.0', event }) : undefined,
  });
}

const PURCHASE = {
  id: 'event-1',
  type: 'INITIAL_PURCHASE',
  app_user_id: A,
  original_app_user_id: '$RCAnonymousID:1234',
  aliases: ['$RCAnonymousID:1234', A],
  period_type: 'NORMAL',
  store: 'APP_STORE',
  environment: 'PRODUCTION',
  product_id: 'com.benchbite.app.premium.yearly',
  purchased_at_ms: Date.parse('2026-12-07T10:00:00Z'),
  original_transaction_id: '1000',
};

Deno.test('a purchase writes the plan RevenueCat holds for the account', async () => {
  const { calls, fetched, ctx } = context({ [A]: subscriber() });
  const response = await handleRevenueCatEvent(request(PURCHASE), ctx);
  assertEquals(response.status, 200);
  assertEquals(fetched, [A]);
  assertEquals(calls, [
    {
      name: 'apply_store_plan',
      args: {
        user_id: A,
        plan: 'premium',
        billing: 'yearly',
        starts: '2026-12-07T10:00:00.000Z',
        ends: '2027-12-07T10:00:00.000Z',
      },
    },
  ]);
});

Deno.test('a trial is kept once per store transaction, and gives the trial plan', async () => {
  const { calls, ctx } = context({ [A]: subscriber(undefined, { trial: true }) });
  await handleRevenueCatEvent(request({ ...PURCHASE, period_type: 'TRIAL' }), ctx);
  assertEquals(calls[0], {
    name: 'record_trial',
    args: {
      user_id: A,
      channel: 'app_store',
      started_at: '2026-12-07T10:00:00.000Z',
      store_transaction: '1000',
    },
  });
  assertEquals(calls[1].args.plan, 'trial');
});

Deno.test('an account without premium in RevenueCat is given the free plan', async () => {
  const { calls, ctx } = context();
  await handleRevenueCatEvent(request({ ...PURCHASE, type: 'EXPIRATION' }), ctx);
  assertEquals(calls, [{ name: 'end_store_plan', args: { user_id: A } }]);
});

Deno.test("premium granted in RevenueCat's dashboard writes nothing", async () => {
  for (const product of ['rc_promo_premium_weekly', 'rc_promo_premium_lifetime']) {
    const granted = subscriber(product, { expires: null as unknown as string });
    const { calls, ctx } = context({ [A]: granted });
    assertEquals((await handleRevenueCatEvent(request(PURCHASE), ctx)).status, 200);
    assertEquals(calls, []);
  }
});

Deno.test('a grant in the dashboard does not hide a store subscription', async () => {
  const both: Subscriber = {
    entitlements: {
      premium: {
        product_identifier: 'rc_promo_premium_lifetime',
        purchase_date: '2026-12-01T10:00:00Z',
        expires_date: null,
      },
    },
    subscriptions: {
      rc_promo_premium_lifetime: {
        purchase_date: '2026-12-01T10:00:00Z',
        expires_date: null,
        store: 'promotional',
      },
      'com.benchbite.app.premium.monthly': {
        store: 'app_store',
        period_type: 'normal',
        purchase_date: '2026-12-07T10:00:00Z',
        expires_date: '2027-01-07T10:00:00Z',
      },
      premium: {
        store: 'play_store',
        period_type: 'trial',
        product_plan_identifier: 'yearly',
        purchase_date: '2026-11-01T10:00:00Z',
        expires_date: '2026-11-08T10:00:00Z',
      },
    },
  };
  const { calls, ctx } = context({ [A]: both });
  await handleRevenueCatEvent(request(PURCHASE), ctx);
  assertEquals(calls, [
    {
      name: 'apply_store_plan',
      args: {
        user_id: A,
        plan: 'premium',
        billing: 'monthly',
        starts: '2026-12-07T10:00:00.000Z',
        ends: '2027-01-07T10:00:00.000Z',
      },
    },
  ]);
});

Deno.test("a purchase in RevenueCat's Test Store gives no plan", async () => {
  const test = subscriber('yearly');
  (test.subscriptions.yearly as Record<string, unknown>).store = 'test_store';
  const { calls, ctx } = context({ [A]: test });
  assertEquals((await handleRevenueCatEvent(request(PURCHASE), ctx)).status, 200);
  assertEquals(calls, [{ name: 'end_store_plan', args: { user_id: A } }]);
});

Deno.test('a subscription from a store that counts is kept beside a Test Store one', () => {
  const both = subscriber('yearly');
  both.subscriptions = {
    yearly: { store: 'test_store', period_type: 'normal' },
    'com.benchbite.app.premium.monthly': {
      store: 'app_store',
      period_type: 'normal',
      purchase_date: '2026-12-07T10:00:00Z',
      expires_date: '2027-01-07T10:00:00Z',
    },
  };
  assertEquals(storePlanOf(both), {
    plan: 'premium',
    billing: 'monthly',
    starts: new Date('2026-12-07T10:00:00Z'),
    ends: new Date('2027-01-07T10:00:00Z'),
  });
});

Deno.test('a subscription without a store gives no plan', () => {
  const unknown = subscriber();
  delete (unknown.subscriptions['com.benchbite.app.premium.yearly'] as Record<string, unknown>)
    .store;
  assertEquals(storePlanOf(unknown), { plan: 'free' });
});

Deno.test('a transfer writes the plan of both accounts', async () => {
  const { calls, ctx } = context({ [B]: subscriber() });
  const transfer = { id: 'event-2', type: 'TRANSFER', transferred_from: [A], transferred_to: [B] };
  assertEquals((await handleRevenueCatEvent(request(transfer), ctx)).status, 200);
  assertEquals(
    calls.map((call) => [call.name, call.args.user_id]),
    [
      ['end_store_plan', A],
      ['apply_store_plan', B],
    ],
  );
});

Deno.test('the dashboard test and ids that are no account write nothing', async () => {
  const { calls, ctx } = context();
  assertEquals(
    (await handleRevenueCatEvent(request({ type: 'TEST', app_user_id: A }), ctx)).status,
    200,
  );
  const anonymous = { ...PURCHASE, app_user_id: '$RCAnonymousID:1', aliases: [] };
  assertEquals((await handleRevenueCatEvent(request(anonymous), ctx)).status, 200);
  assertEquals(calls, []);
});

Deno.test('a wrong or missing authorization is refused, and nothing is read', async () => {
  const { calls, fetched, ctx } = context();
  assertEquals((await handleRevenueCatEvent(request(PURCHASE, 'Bearer guess'), ctx)).status, 401);
  assertEquals((await handleRevenueCatEvent(request(PURCHASE, ''), ctx)).status, 401);
  assertEquals(calls, []);
  assertEquals(fetched, []);
});

Deno.test(
  'without its secrets the function answers a failure, for RevenueCat to send again',
  async () => {
    const { ctx } = context();
    const response = await handleRevenueCatEvent(request(PURCHASE), {
      ...ctx,
      authorization: undefined,
    });
    assertEquals(response.status, 500);
  },
);

Deno.test(
  'a failure to read RevenueCat or to write is answered so the event comes again',
  async () => {
    const unread = context({}, { fetchFails: true });
    assertEquals((await handleRevenueCatEvent(request(PURCHASE), unread.ctx)).status, 500);
    const unwritten = context({ [A]: subscriber() }, { rpcFails: true });
    assertEquals((await handleRevenueCatEvent(request(PURCHASE), unwritten.ctx)).status, 500);
  },
);

Deno.test('other methods and bodies that are no event are refused', async () => {
  const { ctx } = context();
  assertEquals((await handleRevenueCatEvent(request({}, AUTHORIZATION, 'GET'), ctx)).status, 405);
  assertEquals((await handleRevenueCatEvent(request({}), ctx)).status, 400);
  const huge = new Request('http://localhost/revenuecat-webhook', {
    method: 'POST',
    headers: { authorization: AUTHORIZATION },
    body: 'x'.repeat(65 * 1024),
  });
  assertEquals((await handleRevenueCatEvent(huge, ctx)).status, 413);
});

Deno.test('the accounts of an event are its Supabase user ids, once each', () => {
  assertEquals(
    userIdsOf({
      app_user_id: A.toUpperCase(),
      original_app_user_id: A,
      aliases: ['$RCAnonymousID:1', B],
    }),
    [A, B],
  );
});

Deno.test('a trial is read only from a store event with its transaction', () => {
  const trial = { ...PURCHASE, period_type: 'TRIAL' };
  assertEquals(trialOf(trial)?.channel, 'app_store');
  assertEquals(trialOf({ ...trial, store: 'PLAY_STORE' })?.channel, 'play_store');
  assertEquals(trialOf({ ...trial, store: 'PROMOTIONAL' }), undefined);
  assertEquals(trialOf({ ...trial, original_transaction_id: undefined }), undefined);
  assertEquals(trialOf(PURCHASE), undefined);
});

Deno.test('billing is read from the App Store and Google Play product ids', () => {
  assertEquals(billingOf('com.benchbite.app.premium.monthly'), 'monthly');
  assertEquals(billingOf('com.benchbite.app.premium.yearly'), 'yearly');
  assertEquals(billingOf('premium:yearly'), 'yearly');
  assertEquals(billingOf('com.benchbite.app.premium.weekly'), undefined);
});

Deno.test('the plan lasts until the later of expiry and the store grace', () => {
  const plan = storePlanOf(
    subscriber('premium:monthly', {
      expires: '2027-01-07T10:00:00Z',
      grace: '2027-01-23T10:00:00Z',
    }),
  );
  assertEquals(plan, {
    plan: 'premium',
    billing: 'monthly',
    starts: new Date('2026-12-07T10:00:00Z'),
    ends: new Date('2027-01-23T10:00:00Z'),
  });
  assertThrows(() => storePlanOf(subscriber('com.benchbite.app.lifetime')));
});

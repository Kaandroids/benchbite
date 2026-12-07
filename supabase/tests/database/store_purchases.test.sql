-- Premium from the stores (#434, ADR 0200): apply_store_plan() writes what RevenueCat says of a
-- user's premium and keeps a longer plan given by hand, end_store_plan() ends it, record_trial()
-- keeps each trial once, only the service role calls them, and no user reads, forges or removes a
-- trial (ADR 0183).
begin;
create extension if not exists pgtap with schema extensions;

select plan(28);

insert into auth.users (id, email, is_anonymous) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com', false),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com', false),
  ('00000000-0000-0000-0000-00000000000c', null, true),
  ('00000000-0000-0000-0000-00000000000d', 'd@example.com', false);

create function pg_temp.sign_in(user_id uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated')::text, true);
$$;

create function pg_temp.subscription_of(user_id uuid)
returns table (plan public.plan, billing public.billing_period, source public.subscription_source)
language sql as $$
  select s.plan, s.billing, s.source from public.subscriptions s where s.user_id = subscription_of.user_id;
$$;
grant execute on all functions in schema pg_temp to public;

-- Only the service role calls them.
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select throws_ok(
  $$ select public.apply_store_plan('00000000-0000-0000-0000-00000000000a', 'premium', 'yearly',
       now(), now() + interval '1 year') $$,
  '42501', null,
  'A user cannot give themselves a plan from the store'
);
select throws_ok(
  $$ select public.end_store_plan('00000000-0000-0000-0000-00000000000a') $$,
  '42501', null,
  'nor end one'
);
select throws_ok(
  $$ select public.record_trial('00000000-0000-0000-0000-00000000000a', 'app_store', now(), 'x') $$,
  '42501', null,
  'nor record a trial'
);
select throws_ok(
  $$ insert into public.trials (user_id, channel, started_at)
     values ('00000000-0000-0000-0000-00000000000a', 'app_store', now()) $$,
  '42501', null,
  'nor write one into the table'
);
select throws_ok(
  $$ select * from public.trials $$,
  '42501', null,
  'nor read the table'
);
reset role;

set local role service_role;

-- A trial from the store.
select is(
  public.apply_store_plan('00000000-0000-0000-0000-00000000000a', 'trial', 'yearly',
    now(), now() + interval '7 days'),
  true,
  'The service role gives the store''s trial'
);
select is(public.plan_of('00000000-0000-0000-0000-00000000000a'), 'trial', 'which the user is on');
select results_eq(
  $$ select * from pg_temp.subscription_of('00000000-0000-0000-0000-00000000000a') $$,
  $$ values ('trial'::public.plan, 'yearly'::public.billing_period, 'revenuecat'::public.subscription_source) $$,
  'billed yearly, from RevenueCat'
);
select is(
  public.record_trial('00000000-0000-0000-0000-00000000000a', 'app_store', now(), '1000'),
  true,
  'The trial is recorded'
);
select public.record_trial('00000000-0000-0000-0000-00000000000a', 'app_store', now(), '1000');
select is(
  (select count(*)::integer from public.trials where user_id = '00000000-0000-0000-0000-00000000000a'),
  1,
  'once, however often it is reported'
);
select public.record_trial('00000000-0000-0000-0000-00000000000a', 'app_store', now(), '2000');
select is(
  (select count(*)::integer from public.trials where user_id = '00000000-0000-0000-0000-00000000000a'),
  2,
  'and a second store trial is kept too'
);

-- Premium follows, and ends.
select public.apply_store_plan('00000000-0000-0000-0000-00000000000a', 'premium', 'yearly',
  now(), now() + interval '1 year');
select is(public.plan_of('00000000-0000-0000-0000-00000000000a'), 'premium', 'Premium replaces the trial');
select public.apply_store_plan('00000000-0000-0000-0000-00000000000a', 'premium', 'yearly',
  now() - interval '1 year', now() - interval '2 hours');
select is(public.plan_of('00000000-0000-0000-0000-00000000000a'), 'free', 'and a period that ended ends it');
select public.apply_store_plan('00000000-0000-0000-0000-00000000000a', 'premium', 'monthly',
  now() - interval '1 day', now() - interval '1 day');
select ok(
  (select period_end > period_start from public.subscriptions
    where user_id = '00000000-0000-0000-0000-00000000000a'),
  'A period refunded the moment it started still ends after it'
);
select public.apply_store_plan('00000000-0000-0000-0000-00000000000a', 'premium', 'monthly',
  now() - interval '1 day', now() + interval '1 month');
select public.end_store_plan('00000000-0000-0000-0000-00000000000a');
select ok(
  (select period_end <= now() from public.subscriptions
    where user_id = '00000000-0000-0000-0000-00000000000a'),
  'No premium in the store ends the plan from the store now'
);
select is(
  public.plan_of('00000000-0000-0000-0000-00000000000a'), 'premium',
  'after the hour of grace every plan has'
);

-- A plan given by hand.
select public.give_plan('b@example.com', now() - interval '1 day', now() + interval '1 year');
select public.apply_store_plan('00000000-0000-0000-0000-00000000000b', 'premium', 'monthly',
  now(), now() + interval '1 month');
select results_eq(
  $$ select * from pg_temp.subscription_of('00000000-0000-0000-0000-00000000000b') $$,
  $$ values ('premium'::public.plan, 'monthly'::public.billing_period, 'manual'::public.subscription_source) $$,
  'A purchase does not shorten a longer plan given by hand'
);
select public.end_store_plan('00000000-0000-0000-0000-00000000000b');
select ok(
  (select period_end > now() + interval '11 months' from public.subscriptions
    where user_id = '00000000-0000-0000-0000-00000000000b'),
  'nor does the store''s having no premium end it'
);
select public.apply_store_plan('00000000-0000-0000-0000-00000000000b', 'premium', 'yearly',
  now(), now() + interval '2 years');
select results_eq(
  $$ select * from pg_temp.subscription_of('00000000-0000-0000-0000-00000000000b') $$,
  $$ values ('premium'::public.plan, 'yearly'::public.billing_period, 'revenuecat'::public.subscription_source) $$,
  'A purchase that lasts longer replaces it'
);
select public.give_plan('d@example.com', now(), now() + interval '7 days', 'trial');
select is(
  (select channel from public.trials where user_id = '00000000-0000-0000-0000-00000000000d'),
  'by_hand'::public.trial_channel,
  'A trial given by hand is recorded as one had'
);

-- Ids that are no account.
select is(
  public.apply_store_plan('00000000-0000-0000-0000-00000000000c', 'premium', 'monthly',
    now(), now() + interval '1 month'),
  false,
  'A guest gets no plan from the store'
);
select is(
  public.record_trial('00000000-0000-0000-0000-00000000000c', 'app_store', now(), '3000'),
  false,
  'nor a trial'
);
select is(
  public.apply_store_plan('00000000-0000-0000-0000-0000000000ff', 'premium', 'monthly',
    now(), now() + interval '1 month'),
  false,
  'and neither does an id that is no account'
);
select is(
  public.end_store_plan('00000000-0000-0000-0000-00000000000c'),
  false,
  'nor has one to end'
);
reset role;

-- What the user sees: the trial had, whatever their subscription is now.
delete from public.subscriptions where user_id = '00000000-0000-0000-0000-00000000000a';
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select is((public.plan_summary()).had_trial, true, 'A user keeps having had the trial without a subscription');
select throws_ok(
  $$ delete from public.trials $$,
  '42501', null,
  'and cannot remove it'
);
reset role;
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b');
select is((public.plan_summary()).had_trial, true, 'Premium, without a trial, uses the trial up too');
reset role;

-- The record lasts as long as the account.
delete from auth.users where id = '00000000-0000-0000-0000-00000000000a';
select is(
  (select count(*)::integer from public.trials where user_id = '00000000-0000-0000-0000-00000000000a'),
  0,
  'An account''s trials go with it'
);

select * from finish();
rollback;

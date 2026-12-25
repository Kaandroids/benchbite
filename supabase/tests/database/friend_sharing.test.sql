-- What each friend may see (#966, ADR 0238) and the consent to share with friends (#975): nothing
-- before the consent, a default and exceptions, and nothing after the consent is withdrawn, the
-- friend removed or blocked.
begin;
create extension if not exists pgtap with schema extensions;

select plan(31);

insert into auth.users (id, email, is_anonymous) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com', false),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com', false),
  ('00000000-0000-0000-0000-00000000000c', 'c@example.com', false);
insert into public.friendships (user_id, friend_id) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000a');
insert into public.health_data_consents (user_id, policy_version, granted_at) values
  ('00000000-0000-0000-0000-00000000000a', '2026-10-21', now() - interval '1 day'),
  ('00000000-0000-0000-0000-00000000000b', '2026-10-21', now() - interval '1 day');

create function pg_temp.sign_in(user_id uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims', json_build_object(
      'sub', user_id, 'role', 'authenticated', 'is_anonymous', false
    )::text, true);
$$;
-- Whether b may see a's data in a scope, asked as the functions that return friends' data do.
create function pg_temp.b_sees(scope public.share_scope) returns boolean language sql
security definer as $$
  select public.shares(
    '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b', scope
  );
$$;
create function pg_temp.c_sees(scope public.share_scope) returns boolean language sql
security definer as $$
  select public.shares(
    '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000c', scope
  );
$$;
grant execute on all functions in schema pg_temp to public;

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select ok(not pg_temp.b_sees('workouts'), 'Nothing is shared at first');
select throws_ok(
  $$ select public.set_share_default('workouts', true) $$, 'BB077', null,
  'Nothing can be shared before the consent'
);
select throws_ok(
  $$ select * from public.share_defaults $$, '42501', null, 'Clients read no table directly'
);
select ok(
  not has_function_privilege('authenticated', 'public.shares(uuid, uuid, public.share_scope)', 'execute'),
  'Clients cannot ask shares() about others'
);

select public.give_friends_consent();
select isnt(public.my_sharing() ->> 'consentGivenAt', null, 'The consent is recorded');
select public.set_share_default('workouts', true);
select ok(pg_temp.b_sees('workouts'), 'A friend sees a scope of the default');
select ok(not pg_temp.c_sees('workouts'), 'A stranger sees nothing');
select ok(not pg_temp.b_sees('body'), 'and the friend nothing outside it');

-- Exceptions
select public.set_share_exception('00000000-0000-0000-0000-00000000000b', 'workouts', false);
select ok(not pg_temp.b_sees('workouts'), 'An exception shares less with one friend');
select public.set_share_exception('00000000-0000-0000-0000-00000000000b', 'body', true);
select ok(pg_temp.b_sees('body'), 'or more');
select public.set_share_default('records', true);
select ok(pg_temp.b_sees('records'), 'A scope without an exception follows the default as it changes');
select public.set_share_exception('00000000-0000-0000-0000-00000000000b', 'records', true);
select is(
  public.my_sharing() -> 'friends' -> 0 -> 'exceptions',
  '{"body": true, "workouts": false}'::jsonb,
  'An exception that says what the default says is not kept'
);
select public.set_share_default('workouts', false);
select is(
  public.my_sharing() -> 'friends' -> 0 -> 'exceptions',
  '{"body": true}'::jsonb,
  'Nor one the default comes to agree with'
);
select throws_ok(
  $$ select public.set_share_exception('00000000-0000-0000-0000-00000000000c', 'body', true) $$,
  'BB078', null,
  'Exceptions are only for friends'
);

-- Calories and macros go only with the meals.
select public.set_share_default('meal_nutrition', true);
select ok(not pg_temp.b_sees('meal_nutrition'), 'Calories and macros are not shared without the meals');
select public.set_share_default('meals', true);
select ok(pg_temp.b_sees('meal_nutrition'), 'and are with them');

select public.reset_share_exceptions('00000000-0000-0000-0000-00000000000b');
select ok(not pg_temp.b_sees('body'), 'Back to the default, the friend follows it in every scope');

-- What a friend shares back
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b');
select is(
  public.my_sharing() -> 'friends' -> 0 -> 'sharesWithMe',
  '["records", "meals", "meal_nutrition"]'::jsonb,
  'A user sees what a friend shares with them'
);

-- Withdrawing the consent
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select public.set_share_exception('00000000-0000-0000-0000-00000000000b', 'body', true);
select public.withdraw_friends_consent();
select ok(
  not pg_temp.b_sees('records') and not pg_temp.b_sees('body'),
  'Withdrawing the consent stops all sharing at once'
);
select is(public.my_sharing() -> 'defaults', '[]'::jsonb, 'and turns the default off');
select is(public.my_sharing() ->> 'consentGivenAt', null, 'The consent no longer holds');
reset role;
select is(
  (select count(*)::int from public.friends_consent_withdrawals
   where user_id = '00000000-0000-0000-0000-00000000000a'),
  1,
  'The withdrawal is recorded'
);

-- A consent of an older text does not hold.
insert into public.friends_consents (user_id, consent_version)
values ('00000000-0000-0000-0000-00000000000a', '2000-01-01');
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select throws_ok(
  $$ select public.set_share_default('workouts', true) $$, 'BB077', null,
  'A consent to an older text asks again'
);

-- A new version of the text ends the sharing of the old one.
reset role;
insert into public.share_defaults (user_id, scope)
values ('00000000-0000-0000-0000-00000000000a', 'records');
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select is(
  public.my_sharing() -> 'defaults', '[]'::jsonb,
  'Without a consent that holds, nothing is shown as shared'
);
select public.give_friends_consent();
select is(
  public.my_sharing() -> 'defaults', '[]'::jsonb,
  'and agreeing to the new text turns nothing on'
);

-- Removing and blocking
select public.give_friends_consent();
select public.set_share_default('workouts', true);
select public.set_share_exception('00000000-0000-0000-0000-00000000000b', 'body', true);
select public.remove_friend('00000000-0000-0000-0000-00000000000b');
select ok(not pg_temp.b_sees('workouts'), 'A removed friend sees nothing');
reset role;
select is_empty(
  $$ select 1 from public.share_exceptions where user_id = '00000000-0000-0000-0000-00000000000a' $$,
  'and their exceptions go'
);
insert into public.friendships (user_id, friend_id) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000a');
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b');
select public.block_user('00000000-0000-0000-0000-00000000000a');
select ok(not pg_temp.b_sees('workouts'), 'Blocking ends what the blocked friend saw');

-- Withdrawing the consent to process health data at all ends sharing too, for good: giving it
-- again shares nothing until the user turns it on again.
reset role;
delete from public.blocks;
insert into public.friendships (user_id, friend_id) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000a');
select ok(pg_temp.b_sees('workouts'), 'Before the withdrawal, the friend sees the default');
select public.withdraw_health_consent_of('00000000-0000-0000-0000-00000000000a');
insert into public.health_data_consents (user_id, policy_version)
values ('00000000-0000-0000-0000-00000000000a', '2026-10-21');
select ok(not pg_temp.b_sees('workouts'), 'After it and a new health consent, nothing is shared');
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select is(
  public.my_sharing() - 'friends',
  '{"defaults": [], "consentGivenAt": null}'::jsonb,
  'and the default and the consent to share with friends are gone'
);

select * from finish();
rollback;

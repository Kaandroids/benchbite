-- A friend's profile (#966, ADR 0238): only for friends, and each part only when it is shared.
begin;
create extension if not exists pgtap with schema extensions;

select plan(12);

insert into auth.users (id, email, is_anonymous) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com', false),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com', false),
  ('00000000-0000-0000-0000-00000000000c', 'c@example.com', false);
insert into public.friendships (user_id, friend_id) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000a');
insert into public.health_data_consents (user_id, policy_version, granted_at)
values ('00000000-0000-0000-0000-00000000000b', '2026-10-21', now() - interval '1 day');
insert into public.social_profiles (user_id, username, about)
values ('00000000-0000-0000-0000-00000000000b', 'ben', 'Training for a marathon');

-- What b logged: a workout this week, lunch today, water, a weight, a streak and targets.
set local session_replication_role = replica;
insert into public.workout_logs (user_id, name, started_at, finished_at, started_on)
values ('00000000-0000-0000-0000-00000000000b', 'Pull', now() - interval '50 minutes', now(),
  current_date);
insert into public.meal_entries (user_id, day, meal, food_id, grams)
values ('00000000-0000-0000-0000-00000000000b', current_date, 'lunch',
  (select id from public.foods limit 1), 100);
set local session_replication_role = origin;
insert into public.water_days (user_id, day, ml)
values ('00000000-0000-0000-0000-00000000000b', current_date, 1500);
insert into public.weight_entries (user_id, weight_kg, measured_on)
values ('00000000-0000-0000-0000-00000000000b', 82.5, current_date);
insert into public.streak_days (user_id, day, result) values
  ('00000000-0000-0000-0000-00000000000b', current_date - 5, 'missed'),
  ('00000000-0000-0000-0000-00000000000b', current_date - 4, 'done'),
  ('00000000-0000-0000-0000-00000000000b', current_date - 3, 'frozen'),
  ('00000000-0000-0000-0000-00000000000b', current_date - 2, 'done'),
  ('00000000-0000-0000-0000-00000000000b', current_date - 1, 'done');

create function pg_temp.sign_in(user_id uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims', json_build_object(
      'sub', user_id, 'role', 'authenticated', 'is_anonymous', false
    )::text, true);
$$;
grant execute on all functions in schema pg_temp to public;

-- b shares nothing yet.
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
create temp table seen as
  select public.friend_profile('00000000-0000-0000-0000-00000000000b', current_date) as p;
grant select on seen to public;
select is((select p -> 'profile' ->> 'username' from seen), 'ben', 'A friend sees the profile');
select is(
  (select p - 'profile' - 'sharesWithMe' from seen),
  '{"week": null, "today": null, "streak": null, "weight": null, "targets": null}'::jsonb,
  'and nothing else before anything is shared'
);

-- b shares workouts, records and meals, but not calories.
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b');
select public.give_friends_consent();
select public.set_share_default('workouts', true);
select public.set_share_default('records', true);
select public.set_share_default('meals', true);

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
update seen set p = public.friend_profile('00000000-0000-0000-0000-00000000000b', current_date);
select is(
  (select p -> 'sharesWithMe' from seen), '["workouts", "records", "meals"]'::jsonb,
  'The profile says what the friend shares'
);
select is((select p -> 'week' -> 0 ->> 'name' from seen), 'Pull', 'This week''s workouts');
select is((select (p -> 'week' -> 0 ->> 'minutes')::int from seen), 50, 'with their minutes');
select is((select (p ->> 'streak')::int from seen), 4, 'The streak counts back to the last miss');
select is(
  (select p -> 'today' -> 'meals' -> 0 ->> 'entries' from seen), '1', 'Today''s meals'
);
select is(
  (select p -> 'today' -> 'meals' -> 0 -> 'kcal' from seen), 'null'::jsonb,
  'without calories unless they are shared'
);
select is((select (p -> 'today' ->> 'waterMl')::int from seen), 1500, 'and the water');
select is(
  (select p -> 'weight' from seen), 'null'::jsonb, 'Weight stays hidden while not shared'
);

-- A stranger sees nothing.
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000c');
select is(
  public.friend_profile('00000000-0000-0000-0000-00000000000b', current_date), null,
  'A stranger sees no profile'
);

set local role anon;
select throws_ok(
  $$ select public.friend_profile('00000000-0000-0000-0000-00000000000b', current_date) $$,
  '42501', null, 'Anon cannot ask'
);

select * from finish();
rollback;

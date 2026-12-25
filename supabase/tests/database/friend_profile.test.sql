-- A friend's profile (#966, ADR 0238): only for friends, and each part only when it is shared.
begin;
create extension if not exists pgtap with schema extensions;

select plan(18);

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
-- The streak b's own app worked out today, as streak() keeps it.
insert into public.user_streaks (user_id, count, count_on)
values ('00000000-0000-0000-0000-00000000000b', 12, current_date);
-- What b's targets are calculated from: a profile, a goal and the weight above.
insert into public.profiles (
  user_id, sex, birth_year, height_cm, weight_unit, height_unit, activity_level, experience,
  training_setup, training_days, session_minutes
) values (
  '00000000-0000-0000-0000-00000000000b', 'male', 1990, 180, 'kg', 'cm', 'moderate', 'beginner',
  'gym', '{1,3,5}', 60
);
insert into public.goals (user_id, kind) values ('00000000-0000-0000-0000-00000000000b', 'stay_healthy');

create function pg_temp.sign_in(user_id uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims', json_build_object(
      'sub', user_id, 'role', 'authenticated', 'is_anonymous', false
    )::text, true);
$$;
-- b's calculated calories, as their own app reads them.
create function pg_temp.calculated_calories() returns int language sql security definer as $$
  select (public.calculated_nutrition_targets_of('00000000-0000-0000-0000-00000000000b')).calories;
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
select is((select (p ->> 'streak')::int from seen), 12, 'The streak is the one the friend''s app worked out');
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

-- An old streak says nothing of today.
reset role;
update public.user_streaks set count_on = current_date - 5
where user_id = '00000000-0000-0000-0000-00000000000b';
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select is(
  public.friend_profile('00000000-0000-0000-0000-00000000000b', current_date) -> 'streak',
  'null'::jsonb,
  'A streak worked out days ago is not shown'
);

-- Targets, once shared: calculated ones, own ones in use, and a day's kept ones.
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b');
select public.set_share_default('targets', true);
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select is(
  (public.friend_profile('00000000-0000-0000-0000-00000000000b', current_date) -> 'targets'
    ->> 'calories')::int,
  pg_temp.calculated_calories(),
  'Calculated targets show before any meal is logged'
);
reset role;
insert into public.own_nutrition_targets (user_id, calories, protein_g, carbs_g, fat_g)
values ('00000000-0000-0000-0000-00000000000b', 2400, 160, 250, 70);
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select is(
  (public.friend_profile('00000000-0000-0000-0000-00000000000b', current_date) -> 'targets'
    ->> 'calories')::int,
  2400,
  'and the friend''s own targets once they use them'
);
reset role;
insert into public.day_nutrition_targets (user_id, day, calories, protein_g, carbs_g, fat_g)
values ('00000000-0000-0000-0000-00000000000b', current_date, 2100, 150, 220, 60);
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select is(
  (public.friend_profile('00000000-0000-0000-0000-00000000000b', current_date) -> 'targets'
    ->> 'calories')::int,
  2100,
  'and the day''s kept targets over both'
);
select ok(
  not has_function_privilege('authenticated', 'public.nutrition_targets_of(uuid)', 'execute')
    and not has_function_privilege(
      'authenticated', 'public.calculated_nutrition_targets_of(uuid)', 'execute'
    ),
  'Clients cannot read anyone''s targets directly'
);
select ok(
  not has_function_privilege('authenticated', 'public.streak_counts(date)', 'execute'),
  'nor work out the streak without it being kept'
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

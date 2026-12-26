-- The Friends feed (#967, ADR 0239): only shared entries of friends, the newest first, in pages;
-- high fives only on entries the giver may see; what is new for Today; and nothing left once the
-- friendship ends.
begin;
create extension if not exists pgtap with schema extensions;

select plan(30);

insert into auth.users (id, email, is_anonymous) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com', false),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com', false),
  ('00000000-0000-0000-0000-00000000000c', 'c@example.com', false);
insert into public.friendships (user_id, friend_id) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000a');
insert into public.health_data_consents (user_id, policy_version, granted_at)
values ('00000000-0000-0000-0000-00000000000b', '2026-10-21', now() - interval '1 day');
insert into public.social_profiles (user_id, username)
values ('00000000-0000-0000-0000-00000000000b', 'ben');

-- What b logged: a workout of two sets this morning, and lunch an hour later, with water.
set local session_replication_role = replica;
insert into public.workout_logs (id, user_id, name, started_at, finished_at, started_on) overriding system value
values (9001, '00000000-0000-0000-0000-00000000000b', 'Pull', now() - interval '3 hours',
  now() - interval '2 hours', current_date);
insert into public.logged_sets (log_id, user_id, exercise_position, set_position, exercise_id,
  weight_kg, reps)
select 9001, '00000000-0000-0000-0000-00000000000b', 0, n, (select id from public.exercises limit 1),
  50, 10
from generate_series(0, 1) n;
insert into public.meal_entries (user_id, day, meal, food_id, grams, created_at)
values ('00000000-0000-0000-0000-00000000000b', current_date, 'lunch',
  (select id from public.foods limit 1), 100, now() - interval '1 hour');
set local session_replication_role = origin;
insert into public.water_days (user_id, day, ml)
values ('00000000-0000-0000-0000-00000000000b', current_date, 750);

create function pg_temp.sign_in(user_id uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims', json_build_object(
      'sub', user_id, 'role', 'authenticated', 'is_anonymous', false
    )::text, true);
$$;
grant execute on all functions in schema pg_temp to public;

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select is(public.friends_feed(), '[]'::jsonb, 'Nothing shows before the friend shares');

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b');
select public.give_friends_consent();
select public.set_share_default('workouts', true);
select public.set_share_default('meals', true);

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
create temp table feed as select public.friends_feed() as f;
grant select on feed to public;
select is(
  (select jsonb_agg(e ->> 'key') from feed, jsonb_array_elements(f) e),
  jsonb_build_array('meals:' || current_date || ':lunch', 'workout:9001'),
  'Shared entries show, the newest first'
);
select is((select f -> 1 ->> 'name' from feed), 'Pull', 'A workout has its name');
select is((select (f -> 1 ->> 'sets')::int from feed), 2, 'its sets');
select is((select (f -> 1 ->> 'liftedKg')::int from feed), 1000, 'and the weight lifted');
select is((select f -> 1 -> 'friend' ->> 'username' from feed), 'ben', 'Each entry has its friend');
select is((select (f -> 0 ->> 'entries')::int from feed), 1, 'Meals have their foods');
select is((select f -> 0 -> 'kcal' from feed), 'null'::jsonb, 'without calories unless shared');
select is((select (f -> 0 ->> 'waterMl')::int from feed), 750, 'and the day''s water');
select is(
  (select jsonb_array_length(public.friends_feed((f -> 0 ->> 'at')::timestamptz, f -> 0 ->> 'key'))
   from feed), 1,
  'A page goes on before the last entry it showed'
);

-- High fives
select public.set_high_five('00000000-0000-0000-0000-00000000000b', 'workout:9001', true);
select is(
  (public.friends_feed() -> 1 ->> 'highFives')::int, 1, 'A friend gives a high five'
);
select ok((public.friends_feed() -> 1 ->> 'myHighFive')::boolean, 'and sees it as theirs');
select throws_ok(
  $$ select public.set_high_five('00000000-0000-0000-0000-00000000000b', 'workout:1', true) $$,
  'BB079', null, 'A high five needs an entry the giver may see'
);
select public.set_high_five('00000000-0000-0000-0000-00000000000b', 'workout:9001', false);
select is(
  (public.friends_feed() -> 1 ->> 'highFives')::int, 0, 'and can be taken back'
);
select public.set_high_five('00000000-0000-0000-0000-00000000000b', 'workout:9001', true);
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b');
select is(
  public.my_high_fives() -> 0 -> 'friend' ->> 'userId',
  '00000000-0000-0000-0000-00000000000a',
  'The owner sees who gave it'
);
select is(public.my_high_fives() -> 0 ->> 'workoutName', 'Pull', 'and on which workout');

-- Pages: of the same time, none is skipped; and a page holds 1 to 50.
reset role;
set local session_replication_role = replica;
insert into public.meal_entries (user_id, day, meal, food_id, grams, created_at)
values
  ('00000000-0000-0000-0000-00000000000b', current_date - 1, 'breakfast',
    (select id from public.foods limit 1), 100, now() - interval '1 day'),
  ('00000000-0000-0000-0000-00000000000b', current_date - 1, 'dinner',
    (select id from public.foods limit 1), 100, now() - interval '1 day');
set local session_replication_role = origin;
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select is(
  (
    select jsonb_agg(e ->> 'key') from jsonb_array_elements(
      public.friends_feed(before_at => now() - interval '2 hours', page_size => 1)
      || public.friends_feed(
        before_at => (public.friends_feed(before_at => now() - interval '2 hours', page_size => 1)
          -> 0 ->> 'at')::timestamptz,
        before_key => public.friends_feed(before_at => now() - interval '2 hours', page_size => 1)
          -> 0 ->> 'key',
        page_size => 1
      )
    ) e
  ),
  jsonb_build_array(
    'meals:' || (current_date - 1) || ':dinner',
    'meals:' || (current_date - 1) || ':breakfast'
  ),
  'Entries of the same time are not skipped between pages'
);
select is(
  jsonb_array_length(public.friends_feed(page_size => 0)), 1, 'A page holds one at least'
);

-- Calories show once shared.
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b');
select public.set_share_default('meal_nutrition', true);
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select isnt(public.friends_feed() -> 0 -> 'kcal', 'null'::jsonb, 'Calories show once shared');

-- What is new, for Today
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select is((public.feed_summary(current_date) ->> 'newEntries')::int, 4, 'Every entry is new');
select is(
  public.feed_summary(current_date) -> 'trainedToday' -> 0 ->> 'username', 'ben',
  'and the friend trained today'
);
select is((public.feed_summary(current_date) ->> 'requests')::int, 0, 'and no requests wait');
select public.mark_feed_seen();
select is(
  (public.feed_summary(current_date) ->> 'newEntries')::int, 0, 'Looking at the feed clears them'
);
-- A workout that arrives after the look counts as new, though it ended before it.
reset role;
set local session_replication_role = replica;
insert into public.workout_logs (user_id, name, started_at, finished_at, started_on, created_at)
values ('00000000-0000-0000-0000-00000000000b', 'Legs', now() - interval '6 hours',
  now() - interval '5 hours', current_date, clock_timestamp() + interval '1 second');
set local session_replication_role = origin;
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select is(
  (public.feed_summary(current_date) ->> 'newEntries')::int, 1,
  'A workout synced late counts as new'
);

-- Before the first look, only the last week counts as new.
reset role;
delete from public.feed_seen;
set local session_replication_role = replica;
insert into public.workout_logs (user_id, name, started_at, finished_at, started_on, created_at)
values ('00000000-0000-0000-0000-00000000000b', 'Old', now() - interval '20 days 1 hour',
  now() - interval '20 days', current_date - 20, now() - interval '20 days');
set local session_replication_role = origin;
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select is(
  (public.feed_summary(current_date) ->> 'newEntries')::int, 5,
  'Before the first look, only the last week is new'
);

-- A high five needs the scope still shared.
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b');
select public.set_share_default('workouts', false);
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select throws_ok(
  $$ select public.set_high_five('00000000-0000-0000-0000-00000000000b', 'workout:9001', true) $$,
  'BB079', null, 'A high five needs the entry still shared'
);

-- A guest and anon are refused.
reset role;
update auth.users set is_anonymous = true where id = '00000000-0000-0000-0000-00000000000c';
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000c');
select throws_ok($$ select public.friends_feed() $$, 'BB076', null, 'A guest has no feed');
reset role;
update auth.users set is_anonymous = false where id = '00000000-0000-0000-0000-00000000000c';
set local role anon;
select throws_ok($$ select public.feed_summary(current_date) $$, '42501', null, 'Anon cannot ask');

-- A stranger sees nothing, and an ended friendship leaves nothing.
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000c');
select is(public.friends_feed(), '[]'::jsonb, 'A stranger sees nothing');
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b');
select public.remove_friend('00000000-0000-0000-0000-00000000000a');
reset role;
select is_empty(
  $$ select 1 from public.high_fives $$, 'Removing a friend takes the high fives between them'
);

select * from finish();
rollback;

-- The highest heart rate the zones are counted from (#835, ADR 0209): estimated from the age until
-- one of the user's own workouts measures more.
begin;
create extension if not exists pgtap with schema extensions;

select plan(5);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com');

insert into public.profiles (user_id, sex, birth_year, height_cm, activity_level, experience,
  training_days, training_setup, session_minutes, height_unit, weight_unit)
values
  ('00000000-0000-0000-0000-00000000000a', 'male',
    extract(year from now() at time zone 'Etc/GMT-14')::int - 30, 180,
    'sedentary', 'beginner', '{1}', 'gym', 45, 'cm', 'kg'),
  ('00000000-0000-0000-0000-00000000000b', 'female',
    extract(year from now() at time zone 'Etc/GMT-14')::int - 30, 170,
    'sedentary', 'beginner', '{1}', 'gym', 45, 'cm', 'kg');

insert into public.workout_logs (id, user_id, name, started_at, started_on, finished_at,
  heart_rate_avg, heart_rate_max)
  overriding system value values
  (810, '00000000-0000-0000-0000-00000000000a', 'Push', now() - interval '2 hours', current_date,
    now() - interval '1 hour', 130, 171),
  -- Another user's, higher than the estimate, which must not count.
  (811, '00000000-0000-0000-0000-00000000000b', 'Legs', now() - interval '2 hours', current_date,
    now() - interval '1 hour', 150, 199);

create function pg_temp.sign_in(user_id uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated')::text, true);
$$;
grant execute on all functions in schema pg_temp to public;

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');

select results_eq(
  'select bpm, measured from public.max_heart_rate()',
  $$values (187, false)$$,
  'A user aged 30 gets 208 - 0.7 x 30, while no workout of theirs went above it'
);

reset role;
update public.workout_logs set heart_rate_max = 193 where id = 810;
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');

select results_eq(
  'select bpm, measured from public.max_heart_rate()',
  $$values (193, true)$$,
  'The highest a workout measured wins once it is above the estimate'
);

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b');

select results_eq(
  'select bpm, measured from public.max_heart_rate()',
  $$values (199, true)$$,
  'Each user gets their own workouts'' highest'
);

reset role;
delete from public.workout_logs where id = 811;
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b');

select results_eq(
  'select bpm, measured from public.max_heart_rate()',
  $$values (187, false)$$,
  'Another user''s higher heart rate does not count'
);

reset role;
set local role anon;
select throws_ok(
  'select * from public.max_heart_rate()',
  '42501',
  null,
  'Nobody signed out can call it'
);

select * from finish();
rollback;

-- A connected assistant creates, changes and archives the user's workouts and sets their targets,
-- as the app does, marked as its own; it never deletes a workout (#848, ADR 0210).
-- change_workout() changes a workout in place, keeping what the change does not name.
begin;
create extension if not exists pgtap with schema extensions;

select plan(20);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com');
-- Premium, which the archive comes with.
insert into public.subscriptions (user_id, plan, period_start, period_end, billing, source)
  values ('00000000-0000-0000-0000-00000000000a', 'premium', now() - interval '1 day',
    now() + interval '29 days', 'monthly', 'manual');

create function pg_temp.sign_in(user_id uuid, role text, client_id text default null)
returns void language sql as $$
  select set_config('role', role, true),
    set_config('request.jwt.claims', json_strip_nulls(json_build_object(
      'sub', user_id, 'role', role, 'client_id', client_id))::text, true);
$$;
-- Its helpers are called as the signed-in user, while new functions are closed to clients
-- (#529, ADR 0126): only they are opened, and go with the test's session.
grant execute on all functions in schema pg_temp to public;

-- User b's workout, from the app.
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b', 'authenticated');
select set_config('test.b', public.save_workout(jsonb_build_object('name', 'Legs',
  'weekdays', '[1]'::jsonb, 'exercises', jsonb_build_array(jsonb_build_object(
    'exerciseId', 'Plank', 'sets', 3, 'target', jsonb_build_object('seconds', 45),
    'restSeconds', 60))), current_date)::text, true);

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a', 'assistant',
  '11111111-1111-1111-1111-111111111111');
select set_config('test.a', public.save_workout(jsonb_build_object('name', 'Upper',
  'weekdays', '[2, 5]'::jsonb, 'exercises', jsonb_build_array(
    jsonb_build_object('exerciseId', 'Barbell_Bench_Press_-_Medium_Grip', 'sets', 3,
      'target', jsonb_build_object('reps', jsonb_build_object('min', 8, 'max', 12)),
      'restSeconds', 120),
    jsonb_build_object('exerciseId', 'Plank', 'sets', 3,
      'target', jsonb_build_object('seconds', 45), 'restSeconds', 60))), current_date)::text, true);
select is(
  (select assistant_client_id from public.workouts where id = current_setting('test.a')::bigint),
  '11111111-1111-1111-1111-111111111111'::uuid,
  'It creates a workout, marked as its own'
);

select lives_ok(
  $$ select public.change_workout(current_setting('test.a')::bigint, jsonb_build_object(
       'name', 'Upper B', 'weekdays', '[2, 6]'::jsonb,
       'adjust', jsonb_build_array(jsonb_build_object(
         'exerciseId', 'Barbell_Bench_Press_-_Medium_Grip', 'sets', 4,
         'target', jsonb_build_object('reps', jsonb_build_object('min', 6, 'max', 8)))),
       'add', jsonb_build_array(jsonb_build_object('exerciseId', 'Pullups', 'sets', 3,
         'target', jsonb_build_object('reps', jsonb_build_object('min', 5, 'max', 10))))),
       current_date) $$,
  'It renames a workout, moves its days, changes an exercise''s sets and adds one'
);
select results_eq(
  $$ select exercise_id, sets, target_reps_min, target_seconds, rest_seconds
     from public.workout_exercises where workout_id = current_setting('test.a')::bigint
     order by position $$,
  $$ values
       ('Barbell_Bench_Press_-_Medium_Grip', 4::smallint, 6::smallint, null::smallint,
         120::smallint),
       ('Plank', 3::smallint, null::smallint, 45::smallint, 60::smallint),
       ('Pullups', 3::smallint, 5::smallint, null::smallint, 90::smallint) $$,
  'What the change does not name stays as it was, each exercise''s rest too'
);
select results_eq(
  $$ select name, weekdays from public.workouts where id = current_setting('test.a')::bigint $$,
  $$ values ('Upper B', '{2,6}'::smallint[]) $$,
  'The workout has its new name and days'
);
select throws_ok(
  $$ select public.change_workout(current_setting('test.a')::bigint,
       '{"adjust": [{"exerciseId": "Squat", "sets": 2}]}', current_date) $$,
  'BB039', null,
  'An exercise to adjust has to be in the workout'
);
select throws_ok(
  $$ select public.change_workout(current_setting('test.a')::bigint,
       '{"adjust": [{"exerciseId": "Plank", "sets": 2}, {"exerciseId": "Plank", "sets": 5}]}',
       current_date) $$,
  'BB040', null,
  'An exercise is adjusted once'
);
select throws_ok(
  $$ select public.change_workout(current_setting('test.a')::bigint,
       '{"adjust": [{"exerciseId": "Plank", "sets": 4}], "remove": ["Plank"]}', current_date) $$,
  'BB040', null,
  'An exercise is not adjusted and removed at once'
);
select throws_ok(
  $$ select public.change_workout(current_setting('test.b')::bigint,
       '{"name": "Mine"}', current_date) $$,
  'BB006', null,
  'Another user''s workout is not found'
);

select lives_ok(
  $$ select public.set_workout_active(current_setting('test.a')::bigint, false, current_date) $$,
  'It archives a workout'
);
select throws_ok(
  $$ delete from public.workouts where id = current_setting('test.a')::bigint $$,
  '42501', null,
  'It cannot delete one'
);

select lives_ok(
  $$ select public.save_own_targets_within_floor(
       '{"calories": 2200, "proteinG": 150, "carbsG": 220, "fatG": 70}', current_date) $$,
  'It sets the user''s targets'
);
select throws_ok(
  $$ select public.save_own_targets_within_floor(
       '{"calories": 900, "proteinG": 50, "carbsG": 80, "fatG": 20}', current_date) $$,
  'BB037', null,
  'It cannot set them under the calorie floor, as Bite cannot (ADR 0053)'
);
select throws_ok(
  $$ select public.save_own_nutrition_targets(
       '{"calories": 900, "proteinG": 50, "carbsG": 80, "fatG": 20, "inUse": true}', current_date) $$,
  '42501', null,
  'Nor around it, as the app does with a warning'
);

-- The sets' own targets (ADR 0138) and the rest, as the app's editor keeps them.
select set_config('test.c', public.save_workout(jsonb_build_object('name', 'Push',
  'weekdays', '[]'::jsonb, 'exercises', jsonb_build_array(jsonb_build_object(
    'exerciseId', 'Barbell_Bench_Press_-_Medium_Grip', 'sets', 3,
    'target', jsonb_build_object('reps', jsonb_build_object('min', 8, 'max', 12)),
    'restSeconds', 120, 'setTargets', '[{"weightKg": 60, "reps": 10}, {"weightKg": 65, "reps": 9}]'::jsonb
  ))), current_date)::text, true);
select public.change_workout(current_setting('test.c')::bigint,
  '{"adjust": [{"exerciseId": "Barbell_Bench_Press_-_Medium_Grip", "sets": 4, "restSeconds": 150}],
    "add": [{"exerciseId": "Rowing_Stationary", "sets": 1, "target": {"meters": 2000}},
            {"exerciseId": "Plank", "sets": 3, "target": {"seconds": 45}, "restSeconds": 40},
            {"exerciseId": "Pullups", "sets": 3, "target": {"reps": {"min": 5, "max": 8}}}]}',
  current_date);
select results_eq(
  $$ select exercise_id, sets::integer, rest_seconds::integer, set_targets
     from public.workout_exercises where workout_id = current_setting('test.c')::bigint
     order by position $$,
  $$ values
    ('Barbell_Bench_Press_-_Medium_Grip', 4, 150,
     '[{"weightKg": 60, "reps": 10}, {"weightKg": 65, "reps": 9}, {"weightKg": 65, "reps": 9}, {"weightKg": 65, "reps": 9}]'::jsonb),
    ('Rowing_Stationary', 1, 0, null::jsonb),
    ('Plank', 3, 40, null::jsonb),
    ('Pullups', 3, 90, null::jsonb) $$,
  'More sets keep the sets'' own targets, the last one''s for a set added; the rest given, else none for a distance'
);
select public.change_workout(current_setting('test.c')::bigint,
  '{"adjust": [{"exerciseId": "Barbell_Bench_Press_-_Medium_Grip", "sets": 2,
                "target": {"reps": {"min": 4, "max": 6}}}]}', current_date);
select is(
  (select set_targets from public.workout_exercises
   where workout_id = current_setting('test.c')::bigint and position = 0),
  '[{"weightKg": 60, "reps": 10}, {"weightKg": 65, "reps": 9}]'::jsonb,
  'Fewer sets keep as many of them, and a new range leaves them'
);
select public.change_workout(current_setting('test.c')::bigint,
  '{"adjust": [{"exerciseId": "Barbell_Bench_Press_-_Medium_Grip",
                "setTargets": [{"weightKg": 50, "reps": 6}]}]}', current_date);
select is(
  (select set_targets from public.workout_exercises
   where workout_id = current_setting('test.c')::bigint and position = 0),
  '[{"weightKg": 50, "reps": 6}]'::jsonb,
  'It sets the sets'' own targets it is given'
);

-- A superset's exercises share one rest (check_supersets()).
select set_config('test.d', public.save_workout(jsonb_build_object('name', 'Pair',
  'weekdays', '[]'::jsonb, 'exercises', '[
    {"exerciseId": "Barbell_Bench_Press_-_Medium_Grip", "sets": 3,
     "target": {"reps": {"min": 8, "max": 12}}, "restSeconds": 90, "superset": 1},
    {"exerciseId": "Pullups", "sets": 3,
     "target": {"reps": {"min": 5, "max": 8}}, "restSeconds": 90, "superset": 1}]'::jsonb
  ), current_date)::text, true);
select public.change_workout(current_setting('test.d')::bigint,
  '{"adjust": [{"exerciseId": "Pullups", "restSeconds": 60}]}', current_date);
select results_eq(
  $$ select rest_seconds::integer from public.workout_exercises
     where workout_id = current_setting('test.d')::bigint order by position $$,
  $$ values (60), (60) $$,
  'A rest given to an exercise of a superset goes to all of them'
);
select public.change_workout(current_setting('test.d')::bigint,
  '{"swaps": [{"replace": "Pullups", "with": "Rowing_Stationary", "sets": 1,
               "target": {"meters": 500}}]}', current_date);
select results_eq(
  $$ select exercise_id, rest_seconds::integer from public.workout_exercises
     where workout_id = current_setting('test.d')::bigint order by position $$,
  $$ values ('Barbell_Bench_Press_-_Medium_Grip', 60), ('Rowing_Stationary', 60) $$,
  'A distance swapped into a superset keeps its rest'
);
select throws_ok(
  $$ select public.change_workout(current_setting('test.d')::bigint,
       '{"adjust": [{"exerciseId": "Barbell_Bench_Press_-_Medium_Grip", "restSeconds": 30},
                    {"exerciseId": "Rowing_Stationary", "restSeconds": 50}]}', current_date) $$,
  'BB057', null,
  'Two rests for one superset are refused'
);

reset role;
select ok(
  not has_function_privilege('authenticated', 'public.change_workout(bigint, jsonb, date)', 'execute'),
  'change_workout() is the connector''s only'
);

select * from finish();
rollback;

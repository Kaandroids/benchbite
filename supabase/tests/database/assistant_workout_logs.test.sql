-- A connected assistant corrects the sets of a workout the user logged, marked as its own, as the
-- app's history does; it logs none of its own, and touches no one else's (#848, ADR 0210).
begin;
create extension if not exists pgtap with schema extensions;

select plan(5);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com');

create function pg_temp.sign_in(user_id uuid, role text, client_id text default null)
returns void language sql as $$
  select set_config('role', role, true),
    set_config('request.jwt.claims', json_strip_nulls(json_build_object(
      'sub', user_id, 'role', role, 'client_id', client_id))::text, true);
$$;
grant execute on all functions in schema pg_temp to public;

-- Each user's workout, logged in the app.
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a', 'authenticated');
select set_config('test.a', public.log_workout(jsonb_build_object(
  'workoutId', public.save_workout('{"name": "Upper", "weekdays": [], "exercises": [
    {"exerciseId": "Plank", "sets": 1, "target": {"seconds": 45}, "restSeconds": 60}]}',
    current_date),
  'name', 'Upper', 'startedAt', now() - interval '2 hours', 'finishedAt', now() - interval '1 hour',
  'exercises', '[{"exerciseId": "Barbell_Bench_Press_-_Medium_Grip",
                  "sets": [{"weightKg": 60, "reps": 10}, {"weightKg": 60, "reps": 9}]},
                 {"exerciseId": "Plank", "sets": [{"seconds": 45}]}]'::jsonb
))::text, true);
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b', 'authenticated');
select set_config('test.b', public.log_workout(jsonb_build_object(
  'workoutId', public.save_workout('{"name": "Legs", "weekdays": [], "exercises": [
    {"exerciseId": "Plank", "sets": 1, "target": {"seconds": 45}, "restSeconds": 60}]}',
    current_date),
  'name', 'Legs', 'startedAt', now() - interval '2 hours', 'finishedAt', now() - interval '1 hour',
  'exercises', '[{"exerciseId": "Plank", "sets": [{"seconds": 30}]}]'::jsonb
))::text, true);

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a', 'assistant',
  '11111111-1111-1111-1111-111111111111');
select lives_ok(
  $$ select public.edit_workout_log(current_setting('test.a')::bigint,
       '{"exercises": [{"exerciseId": "Barbell_Bench_Press_-_Medium_Grip",
                        "sets": [{"weightKg": 62.5, "reps": 10}, {"weightKg": 60, "reps": 9}]},
                       {"exerciseId": "Plank", "sets": [{"seconds": 45}]}]}') $$,
  'It corrects a logged workout''s sets'
);
select results_eq(
  $$ select weight_kg::numeric, reps::integer from public.logged_sets
     where log_id = current_setting('test.a')::bigint and exercise_position = 0
     order by set_position $$,
  $$ values (62.5::numeric, 10), (60::numeric, 9) $$,
  'The sets are corrected'
);
select is(
  (select assistant_client_id from public.workout_logs where id = current_setting('test.a')::bigint),
  '11111111-1111-1111-1111-111111111111'::uuid,
  'The log is marked as the assistant''s'
);
select throws_ok(
  $$ select public.edit_workout_log(current_setting('test.b')::bigint,
       '{"exercises": [{"exerciseId": "Plank", "sets": [{"seconds": 90}]}]}') $$,
  'BB013', null,
  'Another user''s log is not found'
);
select throws_ok(
  $$ select public.log_workout('{"name": "Mine", "exercises": []}') $$,
  '42501', null,
  'It cannot log a workout of its own'
);

select * from finish();
rollback;

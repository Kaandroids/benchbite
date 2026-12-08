-- A row keeps which assistant last added or changed it (#848, ADR 0210), by the client_id of its
-- token; a change from the app clears it.
begin;
create extension if not exists pgtap with schema extensions;

select plan(8);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'a@example.com');

-- The claims of the request, as the database's functions see them, which write these rows for
-- the app: the user's token, with an assistant's client_id when Auth's OAuth server gave it.
create function pg_temp.sign_in(client_id text default null) returns void language sql as $$
  select set_config('request.jwt.claims', json_strip_nulls(json_build_object(
      'sub', '00000000-0000-0000-0000-00000000000a', 'role', 'authenticated',
      'client_id', client_id))::text, true);
$$;
grant execute on all functions in schema pg_temp to public;

select pg_temp.sign_in('11111111-1111-1111-1111-111111111111');
insert into public.weight_entries (user_id, measured_on, weight_kg)
  values ('00000000-0000-0000-0000-00000000000a', current_date, 80);
select is(
  (select assistant_client_id from public.weight_entries where user_id = '00000000-0000-0000-0000-00000000000a'),
  '11111111-1111-1111-1111-111111111111'::uuid,
  'A row an assistant adds keeps which one'
);

-- Changed from the app, whose token has no client_id.
select pg_temp.sign_in();
update public.weight_entries set weight_kg = 79 where user_id = '00000000-0000-0000-0000-00000000000a';
select is(
  (select assistant_client_id from public.weight_entries where user_id = '00000000-0000-0000-0000-00000000000a'),
  null,
  'A change from the app clears it'
);

select pg_temp.sign_in('33333333-3333-3333-3333-333333333333');
update public.weight_entries set weight_kg = 78 where user_id = '00000000-0000-0000-0000-00000000000a';
select is(
  (select assistant_client_id from public.weight_entries where user_id = '00000000-0000-0000-0000-00000000000a'),
  '33333333-3333-3333-3333-333333333333'::uuid,
  'A row an assistant changes keeps which one'
);

-- A past workout corrected through edit_workout_log(), which rewrites its sets only: the log's
-- row follows who corrected it.
reset role;
insert into public.workouts (id, user_id, name, type, estimated_minutes)
  overriding system value values (900, '00000000-0000-0000-0000-00000000000a', null, 'push', 45);
create function pg_temp.bench(weight numeric) returns jsonb language sql as $$
  select jsonb_build_object('exercises', jsonb_build_array(jsonb_build_object(
    'exerciseId', 'Barbell_Bench_Press_-_Medium_Grip',
    'sets', jsonb_build_array(jsonb_build_object('weightKg', weight, 'reps', 8)))));
$$;
grant execute on all functions in schema pg_temp to public;
select pg_temp.sign_in();
select set_config('role', 'authenticated', true);
select set_config('test.log', public.log_workout(
  pg_temp.bench(80) || jsonb_build_object('workoutId', 900,
    'startedAt', now() - interval '1 hour', 'finishedAt', now() - interval '10 minutes')
)::text, true);
select pg_temp.sign_in('44444444-4444-4444-4444-444444444444');
select public.edit_workout_log(current_setting('test.log')::bigint, pg_temp.bench(85));
reset role;
select is(
  (select assistant_client_id from public.workout_logs where id = current_setting('test.log')::bigint),
  '44444444-4444-4444-4444-444444444444'::uuid,
  'A past workout an assistant corrects keeps which one'
);
select pg_temp.sign_in();
select set_config('role', 'authenticated', true);
select public.edit_workout_log(current_setting('test.log')::bigint, pg_temp.bench(82.5));
reset role;
select is(
  (select assistant_client_id from public.workout_logs where id = current_setting('test.log')::bigint),
  null,
  'Corrected again from the app, it loses the mark'
);

-- The database's own updates leave the mark: a workout held while premium has ended, and the
-- health data put on a log.
select pg_temp.sign_in('55555555-5555-5555-5555-555555555555');
update public.workouts set name = 'Push day' where id = 900;
select pg_temp.sign_in();
update public.workouts set held = true, held_at = now() where id = 900;
-- Even with an assistant's token, which would mark the log if the trigger ran.
select pg_temp.sign_in('66666666-6666-6666-6666-666666666666');
update public.workout_logs set heart_rate_avg = 120
  where id = current_setting('test.log')::bigint;
select is(
  (select assistant_client_id from public.workouts where id = 900),
  '55555555-5555-5555-5555-555555555555'::uuid,
  'A workout held when premium ends keeps who changed it'
);
select is(
  (select assistant_client_id from public.workout_logs where id = current_setting('test.log')::bigint),
  null,
  'Health data on a log leaves its mark as it was'
);

select is(
  (select count(*)::int from pg_trigger t join pg_class c on c.oid = t.tgrelid
   where t.tgname = 'mark_assistant_change'
     and c.relname in ('meal_entries', 'weight_entries', 'workouts', 'workout_logs',
       'own_nutrition_targets')),
  5,
  'Each table an assistant may change keeps it'
);

select * from finish();
rollback;

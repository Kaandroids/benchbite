-- training_history() names each workout of each day with what became of it, as day_training()
-- counts them (#847, ADR 0028, ADR 0041): done, missed, skipped, due or extra, and the day a moved
-- one was planned for. Only the caller's own.
begin;
create extension if not exists pgtap with schema extensions;

select plan(9);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com');

create function pg_temp.sign_in(user_id uuid, role text default 'authenticated')
returns void language sql as $$
  select set_config('role', role, true),
    set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', role)::text, true);
$$;
-- Its helpers are called as the signed-in user, while new functions are closed to clients
-- (#529, ADR 0126): only they are opened, and go with the test's session.
grant execute on all functions in schema pg_temp to public;

-- Last week's Monday: every day of last week is kept, so the test is the same whatever today is.
create function pg_temp.monday() returns date language sql as $$
  select date_trunc('week', current_date)::date - 7;
$$;
grant execute on all functions in schema pg_temp to public;

-- Written as the database, so that each row keeps exactly the day given.
set local session_replication_role = replica;

-- Push was planned last Monday, Wednesday, Thursday and Friday. Monday's moved to Tuesday and was
-- done there; Wednesday's the user skipped; Thursday's moved and was settled by a change of the
-- plan (ADR 0041); Friday's was not done. Another workout was done on Saturday.
insert into public.workouts (id, user_id, name, weekdays, active, estimated_minutes)
  overriding system value
  values (930, '00000000-0000-0000-0000-00000000000a', 'Push', array[1, 3, 4, 5]::smallint[],
    true, 45);
insert into public.planned_days_kept (user_id, through, started_on)
  values ('00000000-0000-0000-0000-00000000000a', current_date - 1, pg_temp.monday() - 14);
insert into public.planned_days (user_id, day, workout_id, name)
select '00000000-0000-0000-0000-00000000000a', pg_temp.monday() + d, 930, 'Push'
from unnest(array[0, 2, 3, 4]) d;
insert into public.workout_moves (user_id, workout_id, from_on, to_on, settled) values
  ('00000000-0000-0000-0000-00000000000a', 930, pg_temp.monday(), pg_temp.monday() + 1, false),
  ('00000000-0000-0000-0000-00000000000a', 930, pg_temp.monday() + 2, null, false),
  ('00000000-0000-0000-0000-00000000000a', 930, pg_temp.monday() + 3, null, true);
insert into public.workout_logs (id, user_id, workout_id, source_workout_id, name, started_at,
  finished_at, started_on)
  overriding system value
  values
    (800, '00000000-0000-0000-0000-00000000000a', 930, 930, 'Push',
      pg_temp.monday() + 1 + time '18:00', pg_temp.monday() + 1 + time '19:00',
      pg_temp.monday() + 1),
    -- Done again that Tuesday, and done on the Wednesday the user skipped.
    (804, '00000000-0000-0000-0000-00000000000a', 930, 930, 'Push',
      pg_temp.monday() + 1 + time '20:00', pg_temp.monday() + 1 + time '20:30',
      pg_temp.monday() + 1),
    (805, '00000000-0000-0000-0000-00000000000a', 930, 930, 'Push',
      pg_temp.monday() + 2 + time '18:00', pg_temp.monday() + 2 + time '19:00',
      pg_temp.monday() + 2),
    (801, '00000000-0000-0000-0000-00000000000a', null, null, 'Run',
      pg_temp.monday() + 5 + time '08:00', pg_temp.monday() + 5 + time '08:30',
      pg_temp.monday() + 5),
    -- User b trained on the Friday.
    (802, '00000000-0000-0000-0000-00000000000b', null, null, 'Legs',
      pg_temp.monday() + 4 + time '18:00', pg_temp.monday() + 4 + time '19:00',
      pg_temp.monday() + 4);

set local session_replication_role = origin;

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');

select results_eq(
  $$ select day - pg_temp.monday(), name, status, planned_for - pg_temp.monday()
     from public.training_history(pg_temp.monday(), pg_temp.monday() + 6, current_date)
     order by day, name, status $$,
  $$ values
       (1, 'Push', 'done', 0),
       (1, 'Push', 'extra', null),
       (2, 'Push', 'extra', null),
       (2, 'Push', 'skipped', null),
       (4, 'Push', 'missed', null),
       (5, 'Run', 'extra', null) $$,
  'Each workout of the week with what became of it: a moved one with its planned day, one done '
    || 'again and one done on the day it was skipped as extra'
);
select is(
  (select count(*)::int from public.training_history(pg_temp.monday(), pg_temp.monday(), current_date)),
  0,
  'A day whose workout moved away holds nothing of it'
);
select is(
  (select count(*)::int
   from public.training_history(pg_temp.monday() + 3, pg_temp.monday() + 3, current_date)),
  0,
  'A day whose move was settled by a change of the plan holds nothing either'
);
select results_eq(
  $$ select sum(done), sum(missed)
     from public.day_training(pg_temp.monday(), pg_temp.monday() + 6, current_date) $$,
  $$ select count(*) filter (where status = 'done'),
       count(*) filter (where status in ('missed', 'skipped'))
     from public.training_history(pg_temp.monday(), pg_temp.monday() + 6, current_date) $$,
  'It names what day_training() counts, a skip counted as missed there'
);

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a', 'assistant');
select is(
  (select count(*)::int
   from public.training_history(pg_temp.monday(), pg_temp.monday() + 6, current_date)),
  6,
  'An assistant the user connected reads it as the user'
);

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b');
select results_eq(
  $$ select name, status
     from public.training_history(pg_temp.monday(), pg_temp.monday() + 6, current_date) $$,
  $$ values ('Legs', 'extra') $$,
  'Only the caller''s own'
);

reset role;

-- User c's legs workout, which has a type and no name, is planned today and tomorrow, and the
-- user skipped tomorrow's.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000c', 'c@example.com');
set local session_replication_role = replica;
insert into public.workouts (id, user_id, name, type, weekdays, active, estimated_minutes)
  overriding system value
  values (931, '00000000-0000-0000-0000-00000000000c', null, 'legs',
    array[extract(isodow from current_date), extract(isodow from current_date + 1)]::smallint[],
    true, 45);
insert into public.planned_days_kept (user_id, through, started_on)
  values ('00000000-0000-0000-0000-00000000000c', current_date - 1, current_date - 30);
insert into public.workout_moves (user_id, workout_id, from_on, to_on, settled)
  values ('00000000-0000-0000-0000-00000000000c', 931, current_date + 1, null, false);
set local session_replication_role = origin;

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000c');
select results_eq(
  $$ select day - current_date, name, type::text, status
     from public.training_history(current_date, current_date + 1, current_date) $$,
  $$ values (0, null::text, 'legs', 'due'), (1, null::text, 'legs', 'skipped') $$,
  'A workout today not done yet is due, one skipped for tomorrow skipped, each with its type'
);
select results_eq(
  $$ select missed from public.day_training(current_date, current_date + 1, current_date) $$,
  $$ values (0), (0) $$,
  'Neither counts as missed before its day has passed'
);

reset role;
select ok(
  not has_function_privilege('anon', 'public.training_history(date, date, date)', 'execute'),
  'Nobody signed out calls it'
);

select * from finish();
rollback;

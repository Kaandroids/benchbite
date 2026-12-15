-- Body measurements: each user's own, one of each kind a day, within their ranges, never ahead.
begin;
create extension if not exists pgtap with schema extensions;

select plan(14);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com');

create function pg_temp.sign_in(user_id uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated')::text, true);
$$;
grant execute on all functions in schema pg_temp to public;

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');

select lives_ok(
  $$ insert into public.body_measurements (kind, measured_on, value)
     values ('waist', current_date, 82.5), ('neck', current_date, 38),
       ('body_fat', current_date - 7, 18.9) $$,
  'Users log their own measurements'
);
select throws_ok(
  $$ insert into public.body_measurements (kind, measured_on, value)
     values ('waist', current_date, 83) $$,
  '23505',
  null,
  'One of each kind a day'
);
-- As the app's upsert sends it: every column it gives is set again.
select lives_ok(
  $$ insert into public.body_measurements (kind, measured_on, value)
     values ('waist', current_date, 83), ('hips', current_date, 96)
     on conflict (user_id, kind, measured_on) do update
       set kind = excluded.kind, measured_on = excluded.measured_on, value = excluded.value $$,
  'A later one that day replaces it'
);
select results_eq(
  $$ select value from public.body_measurements where kind = 'waist' $$,
  $$ values (83.0) $$,
  'The day keeps the later value'
);
select throws_ok(
  $$ insert into public.body_measurements (kind, measured_on, value)
     values ('hips', current_date, 300) $$,
  '23514',
  null,
  'A length stays within 10 and 250 cm'
);
select throws_ok(
  $$ insert into public.body_measurements (kind, measured_on, value)
     values ('body_fat', current_date, 80) $$,
  '23514',
  null,
  'Body fat stays within 2 and 75 %'
);
select throws_ok(
  $$ insert into public.body_measurements (kind, measured_on, value)
     values ('chest', current_date + 2, 100) $$,
  'BB071',
  null,
  'No day still to come'
);
select throws_ok(
  $$ update public.body_measurements set measured_on = current_date + 2 where kind = 'neck' $$,
  'BB071',
  null,
  'Nor moved to a day still to come'
);
select lives_ok(
  $$ delete from public.body_measurements where kind = 'body_fat' $$,
  'Users delete their own measurements'
);

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b');

select is_empty($$ select * from public.body_measurements $$,
  'Users do not see the measurements of others');
update public.body_measurements set value = 99;
delete from public.body_measurements;
select throws_ok(
  $$ insert into public.body_measurements (user_id, kind, measured_on, value)
     values ('00000000-0000-0000-0000-00000000000a', 'calf', current_date, 38) $$,
  '42501',
  null,
  'Users cannot log for others'
);

reset role;
select results_eq(
  $$ select kind::text, value from public.body_measurements order by kind $$,
  $$ values ('hips', 96.0), ('neck', 38.0), ('waist', 83.0) $$,
  'Others can neither change nor delete them'
);

select set_config('role', 'anon', true);
select throws_ok(
  $$ select * from public.body_measurements $$,
  '42501',
  null,
  'Requests without a session cannot read measurements'
);

reset role;
select ok(
  exists (select 1 from public.export_tables() where name = 'body_measurements'),
  'The data export holds them'
);

select * from finish();
rollback;

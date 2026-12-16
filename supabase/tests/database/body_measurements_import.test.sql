-- import_body_measurements() keeps the body fat and waist read from Apple Health or Health Connect
-- (#918, ADR 0224): one of each a day with its source, never over a value entered in Benchbite,
-- within the last 60 days and the table's ranges; any other write makes the day the user's own.
begin;
create extension if not exists pgtap with schema extensions;

select plan(20);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com');

create function pg_temp.sign_in(user_id uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated')::text, true);
$$;
grant execute on all functions in schema pg_temp to public;

create function pg_temp.import(rows jsonb) returns integer language sql as $$
  select public.import_body_measurements(rows, current_date);
$$;
grant execute on all functions in schema pg_temp to public;

create function pg_temp.m(days_ago int, kind text, value numeric, source text default 'Withings')
returns jsonb language sql as $$
  select jsonb_build_object('day', current_date - days_ago, 'kind', kind, 'value', value, 'source', source);
$$;
grant execute on all functions in schema pg_temp to public;

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
insert into public.body_measurements (kind, measured_on, value)
values ('body_fat', current_date - 1, 19.0);

select is(
  pg_temp.import(jsonb_build_array(
    pg_temp.m(0, 'body_fat', 17.64, ' Withings '),
    pg_temp.m(0, 'waist', 82.46),
    pg_temp.m(1, 'body_fat', 18.2),
    pg_temp.m(2, 'body_fat', 18.5)
  )),
  3,
  'Three new values are kept'
);
select results_eq(
  $$ select measured_on, kind::text, value, from_health, source from public.body_measurements
     where user_id = '00000000-0000-0000-0000-00000000000a' order by measured_on desc, kind::text desc $$,
  $$ values (current_date, 'waist', 82.5::numeric(4, 1), true, 'Withings'),
            (current_date, 'body_fat', 17.6::numeric(4, 1), true, 'Withings'),
            (current_date - 1, 'body_fat', 19.0::numeric(4, 1), false, null),
            (current_date - 2, 'body_fat', 18.5::numeric(4, 1), true, 'Withings') $$,
  'Rounded, with their source; the day entered in Benchbite keeps its value'
);

select is(
  pg_temp.import(jsonb_build_array(pg_temp.m(0, 'body_fat', 17.6))),
  0,
  'The same value again changes nothing'
);
select is(
  pg_temp.import(jsonb_build_array(pg_temp.m(0, 'body_fat', 17.2, 'Eufy'))),
  1,
  'A later read of a day replaces the store''s value'
);

update public.body_measurements set value = 83.0
where kind = 'waist' and measured_on = current_date;
select results_eq(
  $$ select value, from_health, source from public.body_measurements
     where kind = 'waist' and measured_on = current_date $$,
  $$ values (83.0::numeric(4, 1), false, null::text) $$,
  'A correction makes the day the user''s own'
);
select is(
  pg_temp.import(jsonb_build_array(pg_temp.m(0, 'waist', 81.0))),
  0,
  'And the store no longer changes it'
);

insert into public.body_measurements (kind, measured_on, value)
values ('body_fat', current_date - 2, 18.4)
on conflict on constraint body_measurements_pkey do update set value = excluded.value;
select results_eq(
  $$ select value, from_health from public.body_measurements
     where kind = 'body_fat' and measured_on = current_date - 2 $$,
  $$ values (18.4::numeric(4, 1), false) $$,
  'An upsert as older builds of the app send makes the day the user''s own too'
);

insert into public.body_measurements (kind, measured_on, value, from_health, source)
values ('neck', current_date, 38.0, true, 'Fake');
select results_eq(
  $$ select from_health, source from public.body_measurements
     where kind = 'neck' and measured_on = current_date $$,
  $$ values (false, null::text) $$,
  'A user cannot write a value as the store''s'
);

select is(
  pg_temp.import(jsonb_build_array(
    pg_temp.m(60, 'body_fat', 18.0),
    pg_temp.m(-1, 'body_fat', 18.0),
    pg_temp.m(3, 'body_fat', 90),
    pg_temp.m(3, 'waist', 5),
    pg_temp.m(3, 'neck', 38),
    jsonb_build_object('day', 'not a day', 'kind', 'waist', 'value', 80),
    jsonb_build_object('day', current_date - 3, 'kind', 'waist', 'value', '80'),
    '"text"'::jsonb
  )),
  0,
  'Days outside the last 60, values outside the ranges, other kinds and malformed entries are left out'
);

select is(
  pg_temp.import(jsonb_build_array(
    pg_temp.m(4, 'waist', 84.0, 'First'),
    pg_temp.m(4, 'waist', 84.4, 'Second')
  )),
  1,
  'Two values of one day and kind keep one'
);
select results_eq(
  $$ select value, source from public.body_measurements
     where kind = 'waist' and measured_on = current_date - 4 $$,
  $$ values (84.4::numeric(4, 1), 'Second') $$,
  'The last one given'
);

select is(
  pg_temp.import(jsonb_build_array(jsonb_build_object('day', current_date - 5, 'kind', 'body_fat', 'value', 18.8))),
  1,
  'A value without a source is kept'
);
select is(
  (select source from public.body_measurements where measured_on = current_date - 5),
  null,
  'With none'
);

select is(
  pg_temp.import(jsonb_build_array(pg_temp.m(59, 'waist', 80.0))),
  1,
  'A day 59 days back is still kept'
);
select lives_ok(
  $$ select public.import_body_measurements(
       (select jsonb_agg(pg_temp.m(0, 'waist', 80)) from generate_series(1, 120)), current_date) $$,
  'Exactly 120 are taken'
);
select throws_ok(
  $$ select public.import_body_measurements(
       (select jsonb_agg(pg_temp.m(0, 'waist', 80)) from generate_series(1, 121)), current_date) $$,
  '22023', null,
  'More than 120 are refused'
);
select throws_ok(
  $$ select public.import_body_measurements('{}'::jsonb, current_date) $$,
  '22023', null,
  'Anything but a list is refused'
);

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b');
select is(
  (select count(*)::int from public.body_measurements),
  0,
  'Another user sees none of them'
);
select is(
  pg_temp.import(jsonb_build_array(pg_temp.m(0, 'body_fat', 21.0))),
  1,
  'And keeps their own'
);

reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;
select throws_ok(
  $$ select public.import_body_measurements('[]'::jsonb, current_date) $$,
  '42501', null,
  'Signed out, it cannot be called'
);

select * from finish();
rollback;

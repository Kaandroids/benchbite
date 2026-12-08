-- A row keeps which assistant last added or changed it (#848, ADR 0210), by the client_id of its
-- token; a change from the app clears it.
begin;
create extension if not exists pgtap with schema extensions;

select plan(4);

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

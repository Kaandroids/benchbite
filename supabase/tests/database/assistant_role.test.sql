-- An assistant's token gets the role `assistant`, which holds no rights of its own (#857,
-- ADR 0207): the hook changes only tokens with a client_id, and only Auth may call it.
begin;
create extension if not exists pgtap with schema extensions;

select plan(12);

select is(
  public.custom_access_token_hook(
    '{"user_id": "00000000-0000-0000-0000-00000000000a", "claims": {"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated", "client_id": "c"}}'
  ) -> 'claims' ->> 'role',
  'assistant',
  'A token with a client_id gets the role assistant'
);
select is(
  public.custom_access_token_hook(
    '{"claims": {"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated", "client_id": "c", "email": "a@example.com"}}'
  ) -> 'claims',
  '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "assistant", "client_id": "c", "email": "a@example.com"}'::jsonb,
  'Its other claims stay as Auth wrote them'
);
select is(
  public.custom_access_token_hook(
    '{"claims": {"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated", "is_anonymous": true}}'
  ),
  '{"claims": {"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated", "is_anonymous": true}}'::jsonb,
  'The app''s tokens, guests'' included, go out unchanged'
);

select ok(
  has_function_privilege('supabase_auth_admin', 'public.custom_access_token_hook(jsonb)', 'execute'),
  'Auth calls the hook'
);
select ok(
  not has_function_privilege('authenticated', 'public.custom_access_token_hook(jsonb)', 'execute')
    and not has_function_privilege('anon', 'public.custom_access_token_hook(jsonb)', 'execute')
    and not has_function_privilege('assistant', 'public.custom_access_token_hook(jsonb)', 'execute'),
  'No client calls it'
);

select ok(
  pg_has_role('authenticator', 'assistant', 'member'),
  'PostgREST can switch to the role'
);
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'v', 'p')
     and (has_table_privilege('assistant', c.oid, 'insert')
       or has_table_privilege('assistant', c.oid, 'update')
       or has_table_privilege('assistant', c.oid, 'delete'))),
  0,
  'The role can write, change or delete in no table'
);
select is(
  (select array_agg(p.oid::regprocedure::text order by p.oid::regprocedure::text)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and has_function_privilege('assistant', p.oid, 'execute')),
  array[
    'check_app_version()', 'day_nutrition(date,date,date)', 'day_training(date,date,date)',
    'food_name_key(text)', 'food_name_pattern(text)', 'food_search_term(text)', 'has_premium()',
    'list_favourite_foods(text)', 'loggable_foods(text)', 'one_rep_max(numeric,integer)',
    'planned_workouts(date,date,date)', 'record_candidates(text)', 'record_history()',
    'search_foods(text,text,boolean)'
  ],
  'The role calls only the read functions of the connector (ADR 0208)'
);
select ok(
  not has_column_privilege('assistant', 'public.profiles', 'birth_year', 'select')
    and not has_column_privilege('assistant', 'public.profiles', 'pregnant_or_breastfeeding', 'select')
    and has_column_privilege('assistant', 'public.profiles', 'weight_unit', 'select'),
  'Of the profile it reads the units only'
);
select is(
  (select count(*)::int from pg_policies
   where schemaname = 'storage' and roles && array['anon', 'assistant', 'public']::name[]),
  0,
  'No file in Storage is open to it'
);

-- It reads as the user it acts for, and only that user's rows.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com');
insert into public.weight_entries (user_id, measured_on, weight_kg)
select u, current_date, 80 from unnest(array[
  '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b'
]::uuid[]) u;
set local role assistant;
set local request.jwt.claims =
  '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "assistant", "client_id": "c"}';
select results_eq(
  'select user_id from public.weight_entries',
  $$ values ('00000000-0000-0000-0000-00000000000a'::uuid) $$,
  'It reads its user''s rows, not another''s'
);
select throws_ok(
  'delete from public.weight_entries',
  '42501', null,
  'It cannot delete them'
);
reset role;

select * from finish();
rollback;

-- An assistant's token gets the role `assistant`, which holds no rights of its own (#857,
-- ADR 0207): the hook changes only tokens with a client_id, and only Auth may call it.
begin;
create extension if not exists pgtap with schema extensions;

select plan(10);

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
  (select count(*)::int from information_schema.role_table_grants
   where grantee = 'assistant'),
  0,
  'The role is granted no table or view'
);
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and has_function_privilege('assistant', p.oid, 'execute')),
  0,
  'The role may call no function of the API'
);
select ok(
  not has_function_privilege('assistant', 'public.check_app_version()', 'execute'),
  'Not even the check every request starts with, so the API refuses it as a whole'
);
select ok(
  not has_schema_privilege('assistant', 'storage', 'usage'),
  'Storage refuses it'
);

select * from finish();
rollback;

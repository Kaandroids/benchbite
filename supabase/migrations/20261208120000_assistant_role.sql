-- An assistant's token gets only the connector's rights (#857, ADR 0207). Auth's OAuth server
-- issues the user's ordinary token to an assistant the user allowed, with the assistant's
-- client_id in it (ADR 0205). The hook below gives such a token the role `assistant`, which
-- PostgREST then runs as: it holds no rights on its own, so it reads and writes nothing until the
-- connector grants it what it needs (#847, #848), and nothing added later reaches it by default.

-- Roles belong to the whole cluster, not to the database, so one may outlive a reset of it.
do $$
begin
  if not exists (select from pg_roles where rolname = 'assistant') then
    create role assistant nologin noinherit;
  end if;
end
$$;

-- PostgREST signs in as `authenticator` and switches to the role a token names.
grant assistant to authenticator;

-- Auth calls this for every access token it issues, at sign-in and at each refresh, with the claims
-- it is about to sign. A token with a client_id, which only the OAuth server gives, is an
-- assistant's; every other token goes out as it came. The claims are otherwise left alone, so the
-- user's id, email and session stay as Auth wrote them.
create function public.custom_access_token_hook(event jsonb)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select case
    when event -> 'claims' ? 'client_id'
      then jsonb_set(event, '{claims,role}', '"assistant"')
    else event
  end;
$$;

revoke execute on function public.custom_access_token_hook(jsonb) from public, anon, authenticated;
grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;

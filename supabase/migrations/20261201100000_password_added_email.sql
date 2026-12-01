-- The first password of an account made with Apple or Google is added to an account that exists, so
-- its email says a password was added rather than welcoming a new account (ADR 0186). As before
-- (ADR 0167): a welcome for the first password of an account made with an email, a notice for any
-- later one.
create or replace function public.request_password_email()
returns trigger
language plpgsql
-- Reads Vault and queues the request, which Auth's role may not.
security definer
set search_path = ''
as $$
begin
  perform public.call_scheduled_function(
    'send-password-email',
    jsonb_build_object(
      'userId', new.id,
      'kind', case
        when coalesce(old.encrypted_password, '') <> '' then 'changed'
        when exists (
          select 1 from auth.identities
          where user_id = new.id and provider in ('apple', 'google')
        ) then 'added'
        else 'welcome'
      end
    ),
    10000
  );
  return new;
exception when others then
  raise warning 'send-password-email is not called: %', sqlerrm;
  return new;
end;
$$;

revoke execute on function public.request_password_email()
  from public, anon, authenticated, service_role;

-- Whether the signed-in account has a password (ADR 0186): an account made with Apple or Google has
-- none until it adds one, in the settings or by resetting a forgotten one, and Auth tells the app
-- neither. The settings offer to add one or to change it by this.
create function public.account_has_password()
returns boolean
language sql
stable
-- Reads auth.users, which callers may not; only whether a password is set, never the password.
security definer
set search_path = ''
as $$
  select coalesce(encrypted_password, '') <> ''
  from auth.users
  where id = (select auth.uid());
$$;

revoke execute on function public.account_has_password() from public, anon;
grant execute on function public.account_has_password() to authenticated;

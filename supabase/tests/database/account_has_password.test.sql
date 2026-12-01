-- account_has_password() tells the signed-in account whether it has a password (ADR 0186), and
-- nothing of another account's.
begin;
create extension if not exists pgtap with schema extensions;

select plan(4);

insert into auth.users (id, email, encrypted_password, email_confirmed_at, is_anonymous) values
  ('00000000-0000-0000-0000-00000000000a', 'apple@privaterelay.appleid.com', '', now(), false),
  ('00000000-0000-0000-0000-00000000000b', 'email@example.com', 'hashed', now(), false);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-00000000000a"}', true);
select is(public.account_has_password(), false, 'An account made with Apple has no password');

select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-00000000000b"}', true);
select is(public.account_has_password(), true, 'An account with a password has one');

reset role;
update auth.users set encrypted_password = 'added'
  where id = '00000000-0000-0000-0000-00000000000a';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-00000000000a"}', true);
select is(public.account_has_password(), true, 'and has one once it is added');

set local role anon;
select throws_ok(
  'select public.account_has_password()', '42501', null, 'Someone signed out may not ask'
);

select * from finish();
rollback;

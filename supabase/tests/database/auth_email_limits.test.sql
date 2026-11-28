-- The auth emails the Send Email Hook counts (ADR 0179): five a day per account and per address,
-- for the service role only.
begin;
create extension if not exists pgtap with schema extensions;

select plan(11);

insert into auth.users (id, email, is_anonymous) values
  ('00000000-0000-0000-0000-0000000000e1', null, true),
  ('00000000-0000-0000-0000-0000000000e2', null, true);

set local role service_role;

select is(
  (select bool_and(public.count_auth_emails('00000000-0000-0000-0000-0000000000e1', array['a@example.com']) is not null)
   from generate_series(1, 5)),
  true,
  'An account gets five emails a day'
);
select is(
  public.count_auth_emails('00000000-0000-0000-0000-0000000000e1', array['b@example.com']),
  null,
  'and not a sixth, to any address'
);
select is(
  public.count_auth_emails('00000000-0000-0000-0000-0000000000e2', array['A@Example.com ']),
  null,
  'An address that had five gets none more from another account, whatever its case'
);
select is(
  cardinality(public.count_auth_emails('00000000-0000-0000-0000-0000000000e2', array['c@example.com', 'd@example.com'])),
  2,
  'A secure email change sends to two addresses'
);
select is(
  (select count(*)::integer from public.auth_email_sends where user_id = '00000000-0000-0000-0000-0000000000e2'),
  2,
  'and counts both'
);
select is(
  (select count(*)::integer from public.auth_email_sends where address_hash = extensions.digest('a@example.com', 'sha256')),
  5,
  'A refused email is not counted, and addresses are kept as hashes'
);

reset role;
update public.auth_email_sends set sent_at = now() - interval '25 hours'
where user_id = '00000000-0000-0000-0000-0000000000e1';
set local role service_role;

select isnt(
  public.count_auth_emails('00000000-0000-0000-0000-0000000000e1', array['b@example.com']),
  null,
  'Emails older than a day no longer count'
);

select public.take_back_auth_emails(
  public.count_auth_emails('00000000-0000-0000-0000-0000000000e2', array['e@example.com'])
);
select is(
  (select count(*)::integer from public.auth_email_sends where address_hash = extensions.digest('e@example.com', 'sha256')),
  0,
  'An email that could not be sent is taken back'
);

reset role;
set local role authenticated;
select throws_ok(
  $$ select public.count_auth_emails('00000000-0000-0000-0000-0000000000e1', array['x@example.com']) $$,
  '42501',
  null,
  'Signed-in users cannot count emails'
);
select throws_ok(
  $$ select public.take_back_auth_emails(array[1::bigint]) $$,
  '42501',
  null,
  'nor take a count back'
);
select throws_ok(
  $$ select * from public.auth_email_sends $$,
  '42501',
  null,
  'nor read what was sent'
);

select * from finish();
rollback;

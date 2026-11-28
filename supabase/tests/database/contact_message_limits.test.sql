-- The messages to support counted (ADR 0180): per address, IP and account, for the service role only.
begin;
create extension if not exists pgtap with schema extensions;

select plan(7);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000c1', 'c1@example.com');

set local role service_role;

select is(
  (select bool_and(public.count_contact_message('a@example.com', extensions.digest(i::text, 'sha256'), null)) from generate_series(1, 5) as i),
  true,
  'An address sends five messages a day'
);
select is(
  public.count_contact_message('A@Example.com ', extensions.digest('other', 'sha256'), null),
  false,
  'and not a sixth, whatever its case'
);
select is(
  (select bool_and(public.count_contact_message('ip' || i || '@example.com', extensions.digest('one ip', 'sha256'), null)) from generate_series(1, 5) as i),
  true,
  'An IP sends five an hour'
);
select is(
  public.count_contact_message('ip6@example.com', extensions.digest('one ip', 'sha256'), null),
  false,
  'and not a sixth'
);
select is(
  (select bool_and(public.count_contact_message('u' || i || '@example.com', null, '00000000-0000-0000-0000-0000000000c1')) from generate_series(1, 5) as i)
  and not public.count_contact_message('u6@example.com', null, '00000000-0000-0000-0000-0000000000c1'),
  true,
  'An account sends five a day from the app'
);

reset role;
set local role authenticated;
select throws_ok(
  $$ select public.count_contact_message('x@example.com', null, null) $$,
  '42501',
  null,
  'Signed-in users cannot count messages'
);
select throws_ok(
  $$ select * from public.contact_message_sends $$,
  '42501',
  null,
  'nor read them'
);

select * from finish();
rollback;

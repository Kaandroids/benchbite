-- The messages to support counted (ADR 0180): per address, IP and account, for the service role only.
begin;
create extension if not exists pgtap with schema extensions;

select plan(10);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000c1', 'c1@example.com');

set local role service_role;

select is(
  (select bool_and(public.count_contact_message('a@example.com', extensions.digest(i::text, 'sha256'), null) is not null) from generate_series(1, 5) as i),
  true,
  'An address sends five messages a day'
);
select is(
  public.count_contact_message('A@Example.com ', extensions.digest('other', 'sha256'), null) is null,
  true,
  'and not a sixth, whatever its case'
);
select is(
  (select bool_and(public.count_contact_message('ip' || i || '@example.com', extensions.digest('one ip', 'sha256'), null) is not null) from generate_series(1, 5) as i),
  true,
  'An IP sends five an hour'
);
select is(
  public.count_contact_message('ip6@example.com', extensions.digest('one ip', 'sha256'), null) is null,
  true,
  'and not a sixth'
);
select is(
  (select bool_and(public.count_contact_message('u' || i || '@example.com', null, '00000000-0000-0000-0000-0000000000c1') is not null) from generate_series(1, 5) as i)
  and public.count_contact_message('u6@example.com', null, '00000000-0000-0000-0000-0000000000c1') is null,
  true,
  'An account sends five a day from the app'
);

-- Fifteen earlier from one IP, two hours ago: the hour has slid, the day has not.
insert into public.contact_message_sends (address_hash, ip_hash, sent_at)
select extensions.digest('old' || i, 'sha256'), extensions.digest('busy ip', 'sha256'), now() - interval '2 hours'
from generate_series(1, 15) as i;
select is(
  public.count_contact_message('new@example.com', extensions.digest('busy ip', 'sha256'), null) is not null,
  true,
  'An IP sends again once its hour has passed'
);
insert into public.contact_message_sends (address_hash, ip_hash, sent_at)
select extensions.digest('older' || i, 'sha256'), extensions.digest('busy ip', 'sha256'), now() - interval '3 hours'
from generate_series(1, 4) as i;
select is(
  public.count_contact_message('newer@example.com', extensions.digest('busy ip', 'sha256'), null) is null,
  true,
  'but not past twenty a day'
);

select is(
  (
    select count(*) from (
      select public.take_back_contact_message(
        public.count_contact_message('back@example.com', extensions.digest('back ip', 'sha256'), null)
      )
    ) as taken
  ) = 1
  and not exists (
    select 1 from public.contact_message_sends
    where address_hash = extensions.digest('back@example.com', 'sha256')
  ),
  true,
  'A message taken back is no longer counted'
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

-- The consent to connect an AI assistant (#898, ADR 0217): Auth giving a grant records the
-- consent with the client and the text's version, ending it records the withdrawal, giving it
-- again records a new consent, a user reads only their own, nobody writes them, and both go with
-- the user.
begin;
create extension if not exists pgtap with schema extensions;

select plan(17);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com');
insert into auth.oauth_clients
  (id, registration_type, redirect_uris, grant_types, client_name, token_endpoint_auth_method)
values
  ('00000000-0000-0000-0000-0000000000c1', 'dynamic', 'https://claude.ai/callback',
    'authorization_code', 'Claude', 'none'),
  ('00000000-0000-0000-0000-0000000000c2', 'dynamic', 'https://example.com/callback',
    'authorization_code', repeat('x', 300), 'none');

create function pg_temp.sign_in(user_id uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated')::text, true);
$$;
grant execute on all functions in schema pg_temp to public;

insert into auth.oauth_consents (id, user_id, client_id, scopes, granted_at) values
  (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a',
    '00000000-0000-0000-0000-0000000000c1', 'openid', '2026-12-10 10:00+00'),
  (gen_random_uuid(), '00000000-0000-0000-0000-00000000000b',
    '00000000-0000-0000-0000-0000000000c2', 'openid', '2026-12-10 10:00+00');

select results_eq(
  $$ select client_id, client_name, consent_version, granted_at from public.assistant_consents
     where user_id = '00000000-0000-0000-0000-00000000000a' $$,
  $$ values ('00000000-0000-0000-0000-0000000000c1'::uuid, 'Claude',
       public.assistant_consent_version(), '2026-12-10 10:00+00'::timestamptz) $$,
  'A grant records the consent with the client, its name and the text''s version'
);
select is(
  (select length(client_name) from public.assistant_consents
    where user_id = '00000000-0000-0000-0000-00000000000b'),
  200,
  'A client''s long name is cut, not a reason for the grant to fail'
);

-- Disconnecting: Auth sets revoked_at.
update auth.oauth_consents set revoked_at = '2026-12-10 11:00+00'
where user_id = '00000000-0000-0000-0000-00000000000a';

select results_eq(
  $$ select client_id, client_name, withdrawn_at from public.assistant_consent_withdrawals
     where user_id = '00000000-0000-0000-0000-00000000000a' $$,
  $$ values ('00000000-0000-0000-0000-0000000000c1'::uuid, 'Claude',
       '2026-12-10 11:00+00'::timestamptz) $$,
  'Revoking the grant records the withdrawal at its time'
);

-- Another change to a revoked grant records nothing.
update auth.oauth_consents set scopes = 'openid email'
where user_id = '00000000-0000-0000-0000-00000000000a';

select is(
  (select count(*)::int from public.assistant_consent_withdrawals
    where user_id = '00000000-0000-0000-0000-00000000000a'),
  1,
  'A revoked grant changed again records no second withdrawal'
);

-- Connecting again: Auth clears revoked_at and moves granted_at.
update auth.oauth_consents set revoked_at = null, granted_at = '2026-12-10 12:00+00'
where user_id = '00000000-0000-0000-0000-00000000000a';

select results_eq(
  $$ select granted_at from public.assistant_consents
     where user_id = '00000000-0000-0000-0000-00000000000a' order by granted_at $$,
  $$ values ('2026-12-10 10:00+00'::timestamptz), ('2026-12-10 12:00+00'::timestamptz) $$,
  'Giving the grant again records a new consent, and keeps the first'
);

-- A change to an active grant that does not give it again records nothing.
update auth.oauth_consents set scopes = 'openid'
where user_id = '00000000-0000-0000-0000-00000000000a';

select is(
  (select count(*)::int from public.assistant_consents
    where user_id = '00000000-0000-0000-0000-00000000000a'),
  2,
  'An active grant''s scopes changing records no new consent'
);

-- A grant deleted while active ends the consent too.
delete from auth.oauth_consents where user_id = '00000000-0000-0000-0000-00000000000a';

select is(
  (select count(*)::int from public.assistant_consent_withdrawals
    where user_id = '00000000-0000-0000-0000-00000000000a'),
  2,
  'Deleting an active grant records the withdrawal'
);

-- The proof outlives the client.
delete from auth.oauth_clients where id = '00000000-0000-0000-0000-0000000000c1';
select is(
  (select count(*)::int from public.assistant_consents
    where user_id = '00000000-0000-0000-0000-00000000000a'),
  2,
  'Deleting the client keeps the consents'
);

-- Auth deletes a client by setting deleted_at, which ends its active grants' consents.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000c', 'c@example.com');
insert into auth.oauth_clients
  (id, registration_type, redirect_uris, grant_types, client_name, token_endpoint_auth_method)
values ('00000000-0000-0000-0000-0000000000c3', 'dynamic', 'https://example.org/callback',
  'authorization_code', 'ChatGPT', 'none');
insert into auth.oauth_consents (id, user_id, client_id, scopes, granted_at) values
  (gen_random_uuid(), '00000000-0000-0000-0000-00000000000c',
    '00000000-0000-0000-0000-0000000000c3', 'openid', '2026-12-10 12:00+00');
update auth.oauth_clients set deleted_at = '2026-12-10 13:00+00'
where id = '00000000-0000-0000-0000-0000000000c3';
select results_eq(
  $$ select client_name, withdrawn_at from public.assistant_consent_withdrawals
     where user_id = '00000000-0000-0000-0000-00000000000c' $$,
  $$ values ('ChatGPT', '2026-12-10 13:00+00'::timestamptz) $$,
  'Auth deleting the client records the end of its active grants'' consents'
);

-- Its grant revoked after, or deleted with the client, does not end the consent again.
update auth.oauth_consents set revoked_at = '2026-12-10 14:00+00'
where user_id = '00000000-0000-0000-0000-00000000000c';
select is(
  (select count(*)::int from public.assistant_consent_withdrawals
    where user_id = '00000000-0000-0000-0000-00000000000c'),
  1,
  'A deleted client''s grant revoked after records no second end'
);
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000d', 'd@example.com');
insert into auth.oauth_clients
  (id, registration_type, redirect_uris, grant_types, client_name, token_endpoint_auth_method)
values ('00000000-0000-0000-0000-0000000000c4', 'dynamic', 'https://example.net/callback',
  'authorization_code', 'Other', 'none');
insert into auth.oauth_consents (id, user_id, client_id, scopes, granted_at) values
  (gen_random_uuid(), '00000000-0000-0000-0000-00000000000d',
    '00000000-0000-0000-0000-0000000000c4', 'openid', '2026-12-10 12:00+00');
update auth.oauth_clients set deleted_at = '2026-12-10 13:00+00'
where id = '00000000-0000-0000-0000-0000000000c4';
delete from auth.oauth_clients where id = '00000000-0000-0000-0000-0000000000c4';
select is(
  (select count(*)::int from public.assistant_consent_withdrawals
    where user_id = '00000000-0000-0000-0000-00000000000d'),
  1,
  'A deleted client''s grant deleted with it records no second end'
);

-- Users read only their own.
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b');
select is(
  (select count(*)::int from public.assistant_consents),
  1,
  'A user reads only their own consents'
);
select is(
  (select count(*)::int from public.assistant_consent_withdrawals),
  0,
  'A user reads only their own withdrawals'
);
select throws_ok(
  $$ insert into public.assistant_consents (user_id, client_id, consent_version)
     values ('00000000-0000-0000-0000-00000000000b', gen_random_uuid(), 'x') $$,
  '42501', null,
  'A user cannot record a consent'
);
select throws_ok(
  $$ delete from public.assistant_consent_withdrawals $$,
  '42501', null,
  'A user cannot delete a withdrawal'
);
reset role;

-- Deleting the user deletes their grant and the proof, and records nothing on the way.
delete from auth.users where id = '00000000-0000-0000-0000-00000000000b';
select is(
  (select count(*)::int from public.assistant_consents
    where user_id = '00000000-0000-0000-0000-00000000000b'),
  0,
  'Deleting the user deletes their consents'
);
select is(
  (select count(*)::int from public.assistant_consent_withdrawals
    where user_id = '00000000-0000-0000-0000-00000000000b'),
  0,
  'Deleting the user records no withdrawal'
);

select * from finish();
rollback;

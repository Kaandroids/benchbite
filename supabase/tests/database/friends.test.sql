-- Friends by code or link (#821, ADR 0237): codes, requests, friendships and blocks change only
-- through their functions, which check the caller, and friends read each other's profile.
begin;
create extension if not exists pgtap with schema extensions;

select plan(42);

-- a and b have accounts and usernames, c has an account but no username, g is a guest.
insert into auth.users (id, email, is_anonymous) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com', false),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com', false),
  ('00000000-0000-0000-0000-00000000000c', 'c@example.com', false),
  ('00000000-0000-0000-0000-00000000000d', 'd@example.com', false),
  ('00000000-0000-0000-0000-00000000000e', 'e@example.com', false),
  ('00000000-0000-0000-0000-000000000009', null, true);
insert into public.social_profiles (user_id, username, photo_path) values
  ('00000000-0000-0000-0000-00000000000a', 'anna',
    '00000000-0000-0000-0000-00000000000a/11111111-1111-1111-1111-111111111111.jpg'),
  ('00000000-0000-0000-0000-00000000000b', 'ben', null),
  ('00000000-0000-0000-0000-00000000000d', 'dora', null),
  ('00000000-0000-0000-0000-00000000000e', 'emre', null);
insert into storage.objects (bucket_id, name) values
  ('profile-photos', '00000000-0000-0000-0000-00000000000a/11111111-1111-1111-1111-111111111111.jpg');

create function pg_temp.sign_in(user_id uuid, guest boolean default false) returns void
language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims', json_build_object(
      'sub', user_id, 'role', 'authenticated', 'is_anonymous', guest
    )::text, true);
$$;
grant execute on all functions in schema pg_temp to public;

-- Codes
select pg_temp.sign_in('00000000-0000-0000-0000-000000000009', true);
select throws_ok($$ select public.my_friend_code() $$, 'BB076', null, 'A guest has no code');
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000c');
select throws_ok(
  $$ select public.my_friend_code() $$, 'BB073', null,
  'A user without a username sets one up before getting a code'
);
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
create temp table a_code as select public.my_friend_code() as code;
grant select on a_code to public;
select matches((select code from a_code), '^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$', 'A code is 8 clear characters');
select is(public.my_friend_code(), (select code from a_code), 'and stays the same');
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b');
create temp table b_code as select public.my_friend_code() as code;
grant select on b_code to public;
create temp table b_old as select code from b_code;
grant select on b_old to public;
update b_code set code = public.renew_friend_code();
select isnt((select code from b_code), (select code from b_old), 'A renewed code is new');

-- Requests
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select throws_ok(
  format('select public.send_friend_request(%L)', (select code from a_code)), 'BB074', null,
  'The user''s own code sends nothing'
);
select is(
  public.send_friend_request((select code from b_old)), 'unknown', 'A renewed code finds no one'
);
select is(
  public.send_friend_request(lower(replace((select code from b_code), '-', ' '))),
  'sent',
  'A code typed in lower case and without the dash sends a request'
);
select is(
  public.send_friend_request((select code from b_code)), 'sent', 'Sending it again changes nothing'
);
reset role;
select is(
  (select count(*)::int from public.friend_requests), 1, 'One request stands'
);
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select throws_ok(
  $$ select * from public.friend_requests $$, '42501', null, 'Clients read no table directly'
);
select is(
  public.friends_overview() -> 'sent' -> 0 ->> 'username', 'ben', 'The sender sees whom they asked'
);
select isnt_empty(
  $$ select 1 from public.social_profiles where username = 'ben' $$,
  'and reads their profile'
);

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b');
select is(
  public.friends_overview() -> 'received' -> 0 ->> 'username', 'anna', 'The user sees who asked'
);
select isnt_empty(
  $$ select 1 from storage.objects where bucket_id = 'profile-photos' $$,
  'and their photo'
);
select ok(public.accept_friend_request('00000000-0000-0000-0000-00000000000a'), 'and accepts');
select ok(
  not public.accept_friend_request('00000000-0000-0000-0000-00000000000a'),
  'A request already gone accepts nothing'
);
select is(
  jsonb_array_length(public.friends_overview() -> 'friends'), 1, 'They are friends'
);
select is(
  jsonb_array_length(public.friends_overview() -> 'received'), 0, 'and the request is gone'
);

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select is(
  public.friends_overview() -> 'friends' -> 0 ->> 'username', 'ben', 'on both sides'
);
select is(
  public.send_friend_request((select code from b_code)), 'friends',
  'A code of a friend says so'
);

-- A stranger sees no profile.
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000d');
select is_empty(
  $$ select 1 from public.social_profiles where username in ('anna', 'ben') $$,
  'A stranger reads no profile'
);
select is_empty(
  $$ select 1 from storage.objects where bucket_id = 'profile-photos' $$,
  'and no photo'
);

-- Asking someone who asked first makes friends.
select is(public.send_friend_request((select code from a_code)), 'sent', 'd asks a');
select public.my_friend_code();
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
create temp table d_code as select null::text as code;
grant all on d_code to public;
reset role;
update d_code set code = (select code from public.friend_codes
  where user_id = '00000000-0000-0000-0000-00000000000d');
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select is(
  public.send_friend_request((select code from d_code)), 'friends',
  'Asking someone who asked first makes friends'
);

-- Removing
select lives_ok(
  $$ select public.remove_friend('00000000-0000-0000-0000-00000000000d') $$, 'a removes d'
);
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000d');
select is(
  jsonb_array_length(public.friends_overview() -> 'friends'), 0, 'for both'
);

-- Declining and cancelling
select is(public.send_friend_request((select code from b_code)), 'sent', 'd asks b');
select lives_ok(
  $$ select public.cancel_friend_request('00000000-0000-0000-0000-00000000000b') $$,
  'and cancels'
);
select is(public.send_friend_request((select code from b_code)), 'sent', 'd asks b again');
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b');
select public.decline_friend_request('00000000-0000-0000-0000-00000000000d');
select is(
  jsonb_array_length(public.friends_overview() -> 'received'), 0, 'b declines'
);

-- Blocking
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select public.block_user('00000000-0000-0000-0000-00000000000b');
select is(
  jsonb_array_length(public.friends_overview() -> 'friends'), 0,
  'Blocking a friend ends the friendship'
);
select is(
  public.friends_overview() -> 'blocked' -> 0 ->> 'userId',
  '00000000-0000-0000-0000-00000000000b',
  'and lists the user as blocked'
);
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b');
select is(
  public.send_friend_request((select code from a_code)), 'unknown',
  'A blocked user cannot send a request, and is told no more than for a wrong code'
);
select is_empty(
  $$ select 1 from storage.objects where bucket_id = 'profile-photos' $$,
  'and sees the photo no more'
);
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select public.unblock_user('00000000-0000-0000-0000-00000000000b');
select is(public.send_friend_request((select code from b_code)), 'sent', 'Unblocking lets them ask again');

-- Guessing codes is slow: each wrong code counts, though the call does not fail.
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000d');
select is(
  (select count(*)::int from generate_series(1, 20) g
   where public.send_friend_request('2222-2222') = 'unknown'),
  20,
  'Wrong codes find no one'
);
select throws_ok(
  format('select public.send_friend_request(%L)', (select code from a_code)), 'BB075', null,
  'After 20 wrong codes in an hour, no more tries for now'
);

-- Requests sent count as sent when cancelled, so sending and cancelling is limited too; and
-- sending makes the sender no code.
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000e');
do $$
begin
  for i in 1..50 loop
    perform public.send_friend_request((select code from b_code));
    perform public.cancel_friend_request('00000000-0000-0000-0000-00000000000b');
  end loop;
end;
$$;
select throws_ok(
  format('select public.send_friend_request(%L)', (select code from b_code)), 'BB075', null,
  'After 50 requests in a day, cancelled ones too, no more for now'
);
reset role;
select is_empty(
  $$ select 1 from public.friend_codes where user_id = '00000000-0000-0000-0000-00000000000e' $$,
  'Sending requests makes the sender no code'
);

-- Old tries and sends are removed each night; those the limits still count stay.
insert into public.friend_code_tries (user_id, tried_at) values
  ('00000000-0000-0000-0000-00000000000e', now() - interval '3 days');
insert into public.friend_request_sends (user_id, sent_at) values
  ('00000000-0000-0000-0000-00000000000e', now() - interval '3 days');
select public.remove_old_friend_limit_rows();
select is(
  (select count(*)::int from public.friend_code_tries where tried_at < now() - interval '2 days')
    + (select count(*)::int from public.friend_request_sends where sent_at < now() - interval '2 days')
    + (select count(*)::int from public.friend_request_sends
       where user_id = '00000000-0000-0000-0000-00000000000e'),
  50,
  'The night removes old tries and sends, and keeps the recent ones'
);

-- The list of blocked users keeps the name as it was when blocked.
reset role;
insert into public.profiles (
  user_id, sex, birth_year, height_cm, weight_unit, height_unit, activity_level, experience,
  training_setup, training_days, session_minutes, display_name
) values (
  '00000000-0000-0000-0000-00000000000d', 'female', 1992, 168, 'kg', 'cm', 'moderate',
  'beginner', 'gym', '{1,3,5}', 45, 'Dora'
) on conflict (user_id) do update set display_name = 'Dora';
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select public.block_user('00000000-0000-0000-0000-00000000000d');
reset role;
update public.profiles set display_name = 'Dora K'
where user_id = '00000000-0000-0000-0000-00000000000d';
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select is(
  (select b ->> 'name' from jsonb_array_elements(public.friends_overview() -> 'blocked') b
   where b ->> 'userId' = '00000000-0000-0000-0000-00000000000d'),
  'Dora',
  'A blocked user is listed by the name they had when blocked, not their name now'
);

select * from finish();
rollback;

-- Reports of profiles and removals of what breaks the rules (#970, ADR 0240): a user reports only a
-- profile they may see, as it is then, once a day and at most ten a day, and may block its owner
-- with it; users read no report; support removes parts of a profile, which is kept with its reason;
-- both go after 180 days.
begin;
create extension if not exists pgtap with schema extensions;

select plan(24);

insert into auth.users (id, email, is_anonymous) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com', false),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com', false),
  ('00000000-0000-0000-0000-00000000000c', 'c@example.com', false),
  ('00000000-0000-0000-0000-00000000000d', 'd@example.com', false),
  ('00000000-0000-0000-0000-00000000000e', null, true);
-- a and b are friends; c asked a; d is a stranger to a.
insert into public.friendships (user_id, friend_id) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000a');
insert into public.friend_requests (user_id, friend_id)
values ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000a');
set local session_replication_role = replica;
insert into public.profiles (user_id, sex, birth_year, height_cm, activity_level, experience,
  training_days, training_setup, session_minutes, height_unit, weight_unit, display_name)
values ('00000000-0000-0000-0000-00000000000b', 'male', 1990, 180, 'sedentary', 'beginner',
  '{1}', 'gym', 45, 'cm', 'kg', 'Ben');
set local session_replication_role = origin;
insert into public.social_profiles (user_id, username, about, photo_path) values (
  '00000000-0000-0000-0000-00000000000b', 'ben', 'Buy my pills',
  '00000000-0000-0000-0000-00000000000b/11111111-1111-1111-1111-111111111111.jpg'
);

create function pg_temp.sign_in(user_id uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims', json_build_object(
      'sub', user_id, 'role', 'authenticated', 'is_anonymous', false
    )::text, true);
$$;
grant execute on all functions in schema pg_temp to public;

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');

select is(
  public.report_profile('00000000-0000-0000-0000-00000000000b', 'spam'), true,
  'A user reports a friend''s profile'
);
select is(
  public.report_profile('00000000-0000-0000-0000-00000000000b', 'text'), false,
  'and the same profile again that day is taken as sent, and dropped'
);
select is(
  public.report_profile('00000000-0000-0000-0000-00000000000c', 'photo'), true,
  'One who asked to be friends is reported too'
);
select throws_ok(
  $$ select public.report_profile('00000000-0000-0000-0000-00000000000d', 'spam') $$,
  'BB080', null, 'A profile the user may not see is not reported'
);
select throws_ok(
  $$ select public.report_profile('00000000-0000-0000-0000-00000000000a', 'spam') $$,
  'BB080', null, 'nor the user''s own'
);
select throws_ok(
  $$ select public.report_profile(null, 'spam') $$,
  'BB080', null, 'nor no profile at all'
);
select throws_ok(
  $$ select * from public.profile_reports $$,
  '42501', null, 'Users read no report'
);
select throws_ok(
  $$ insert into public.profile_reports (reported_id, reason)
     values ('00000000-0000-0000-0000-00000000000d', 'spam') $$,
  '42501', null, 'nor write one but through report_profile()'
);
select throws_ok(
  $$ select public.remove_profile_content('00000000-0000-0000-0000-00000000000b', array['about'], 'spam') $$,
  '42501', null, 'Users cannot remove what is in a profile'
);

-- A guest has no friends to report, and anon may not call it.
select set_config('request.jwt.claims', json_build_object(
  'sub', '00000000-0000-0000-0000-00000000000e', 'role', 'authenticated', 'is_anonymous', true
)::text, true);
select throws_ok(
  $$ select public.report_profile('00000000-0000-0000-0000-00000000000b', 'spam') $$,
  'BB076', null, 'A guest cannot report'
);
set local role anon;
select throws_ok(
  $$ select public.report_profile('00000000-0000-0000-0000-00000000000b', 'spam') $$,
  '42501', null, 'nor anon'
);
reset role;

select results_eq(
  $$ select reason::text, name, username, about, photo_path from public.profile_reports
     where reported_id = '00000000-0000-0000-0000-00000000000b' $$,
  $$ values ('spam', 'Ben', 'ben', 'Buy my pills',
       '00000000-0000-0000-0000-00000000000b/11111111-1111-1111-1111-111111111111.jpg') $$,
  'A report keeps the profile as it was'
);
select ok(
  not exists (select 1 from public.blocks),
  'A report blocks no one unless asked'
);

-- Blocking with the report ends the friendship.
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select is(
  public.report_profile('00000000-0000-0000-0000-00000000000c', 'other', true), false,
  'A second report the same day still blocks when asked'
);
reset role;
select ok(
  exists (
    select 1 from public.blocks
    where user_id = '00000000-0000-0000-0000-00000000000a'
      and blocked_id = '00000000-0000-0000-0000-00000000000c'
  ) and not exists (select 1 from public.friend_requests),
  'and the request ends with the block'
);

-- At most ten reports a day: earlier ones fill the day.
insert into public.profile_reports (user_id, reported_id, reason)
select '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000d', 'spam'
from generate_series(1, 10);
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b');
select is(
  public.report_profile('00000000-0000-0000-0000-00000000000a', 'spam'), false,
  'An eleventh report in a day is dropped'
);
reset role;
update public.profile_reports set created_at = now() - interval '2 days'
where user_id = '00000000-0000-0000-0000-00000000000b';
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b');
select is(
  public.report_profile('00000000-0000-0000-0000-00000000000a', 'spam'), true,
  'and the next day counts afresh'
);
reset role;

-- Support removes the about text and the photo.
select ok(
  public.remove_profile_content(
    '00000000-0000-0000-0000-00000000000b', array['about', 'photo'], 'spam', 'Ads are not allowed.'
  ) is not null,
  'Support removes parts of a profile'
);
select results_eq(
  $$ select about, photo_path, username from public.social_profiles
     where user_id = '00000000-0000-0000-0000-00000000000b' $$,
  $$ values (null::text, null::text, 'ben'::text) $$,
  'which empties only those parts'
);
select results_eq(
  $$ select parts, reason::text, note, photo_path from public.profile_removals $$,
  $$ values (array['about', 'photo'], 'spam', 'Ads are not allowed.',
       '00000000-0000-0000-0000-00000000000b/11111111-1111-1111-1111-111111111111.jpg') $$,
  'and keeps what was removed, why, and the photo to delete'
);
select lives_ok(
  $$ select public.remove_profile_content('00000000-0000-0000-0000-00000000000b', array['name'], 'text') $$,
  'The name is removed as well'
);
select is(
  (select display_name from public.profiles where user_id = '00000000-0000-0000-0000-00000000000b'),
  null, 'from the profile'
);
select throws_ok(
  $$ select public.remove_profile_content('00000000-0000-0000-0000-00000000000b', array['age'], 'text') $$,
  '23514', null, 'Only the known parts are removed'
);

-- After 180 days both go.
update public.profile_reports set created_at = now() - interval '181 days';
update public.profile_removals set created_at = now() - interval '181 days';
select public.remove_old_profile_reports();
select ok(
  not exists (select 1 from public.profile_reports)
    and not exists (select 1 from public.profile_removals),
  'Reports and removals go after 180 days'
);

select * from finish();
rollback;

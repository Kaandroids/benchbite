-- The profile friends see (#973, ADR 0236): each user reads and changes only their own, a guest
-- makes none, usernames are unique and checked, and the photos stay in the user's folder.
begin;
create extension if not exists pgtap with schema extensions;

select plan(30);

insert into auth.users (id, email, is_anonymous) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com', false),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com', false),
  ('00000000-0000-0000-0000-00000000000c', null, true);

insert into public.profiles (
  user_id, sex, birth_year, height_cm, weight_unit, height_unit, activity_level, experience,
  training_setup, training_days, session_minutes
)
select id, 'male', 1990, 180, 'kg', 'cm', 'moderate', 'beginner', 'gym', '{1,3,5}', 60
from auth.users
where id in (
  '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b',
  '00000000-0000-0000-0000-00000000000c'
);

-- The Storage API deletes with this set; without it storage refuses every delete.
select set_config('storage.allow_delete_query', 'true', true);

create function pg_temp.sign_in(user_id uuid, guest boolean default false) returns void
language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims', json_build_object(
      'sub', user_id, 'role', 'authenticated', 'is_anonymous', guest
    )::text, true);
$$;
-- Its helpers are called as the signed-in user, while new functions are closed to clients
-- (#529, ADR 0126): only they are opened, and go with the test's session.
grant execute on all functions in schema pg_temp to public;

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select lives_ok(
  $$ insert into public.social_profiles (username, about, photo_path)
     values ('kaan', 'Training 4 days a week.',
       '00000000-0000-0000-0000-00000000000a/11111111-1111-1111-1111-111111111111.jpg') $$,
  'A user with an account creates their profile'
);
select is(
  (select username from public.social_profiles),
  'kaan',
  'A user reads their own profile'
);
select lives_ok(
  $$ update public.social_profiles set about = e'Line one\nLine two' $$,
  'The about text may hold line breaks'
);
select throws_ok(
  $$ update public.social_profiles set about = repeat('a', 151) $$,
  '23514', null,
  'The about text is at most 150 characters'
);
select throws_ok(
  $$ update public.social_profiles set about = ' padded ' $$,
  '23514', null,
  'The about text has no spaces around it'
);
select throws_ok(
  $$ update public.social_profiles set about = e'a\tb' $$,
  '23514', null,
  'The about text has no control characters but line breaks'
);
select throws_ok(
  $$ update public.social_profiles set username = 'Kaan' $$,
  '23514', null,
  'Usernames are lower case'
);
select throws_ok(
  $$ update public.social_profiles set username = 'ka' $$,
  '23514', null,
  'Usernames have at least 3 characters'
);
select throws_ok(
  $$ update public.social_profiles set username = '.kaan' $$,
  '23514', null,
  'Usernames do not start with a dot'
);
select throws_ok(
  $$ update public.social_profiles set username = 'ka..an' $$,
  '23514', null,
  'Usernames have no two dots in a row'
);
select throws_ok(
  $$ update public.social_profiles
     set photo_path = '00000000-0000-0000-0000-00000000000b/11111111-1111-1111-1111-111111111111.jpg' $$,
  '23514', null,
  'The photo is in the user''s own folder'
);
select ok(public.username_available('KAAN'), 'A user''s own username is free for them');
select lives_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('profile-photos', '00000000-0000-0000-0000-00000000000a/1.jpg') $$,
  'Users upload photos to their own folder'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('profile-photos', '00000000-0000-0000-0000-00000000000b/1.jpg') $$,
  '42501', null,
  'Users cannot upload photos to the folder of another user'
);

select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('profile-photos', '00000000-0000-0000-0000-00000000000a/a/1.jpg') $$,
  '42501', null,
  'Photos sit directly in the user''s folder, where deleting the user finds them'
);
select lives_ok(
  $$ insert into storage.objects (bucket_id, name) values
     ('profile-photos', '00000000-0000-0000-0000-00000000000a/2.jpg'),
     ('profile-photos', '00000000-0000-0000-0000-00000000000a/3.jpg') $$,
  'A folder holds up to 3 photos'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('profile-photos', '00000000-0000-0000-0000-00000000000a/4.jpg') $$,
  '42501', null,
  'and no more, so no one fills the bucket'
);

-- A token that outlives its user, deleted already.
select pg_temp.sign_in('00000000-0000-0000-0000-0000000000dd');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('profile-photos', '00000000-0000-0000-0000-0000000000dd/1.jpg') $$,
  '42501', null,
  'A user who is gone uploads no photo'
);

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b');
select is_empty(
  $$ select 1 from public.social_profiles $$,
  'Users cannot read the profile of another user, before friends exist'
);
select ok(not public.username_available(' Kaan '), 'A username taken by another user is not free');
select throws_ok(
  $$ insert into public.social_profiles (username) values ('kaan') $$,
  '23505', null,
  'Usernames are unique'
);
select is_empty(
  $$ select 1 from storage.objects where bucket_id = 'profile-photos' $$,
  'Users cannot read the photos of another user'
);
select is_empty(
  $$ delete from storage.objects where bucket_id = 'profile-photos' returning 1 $$,
  'Users cannot remove the photos of another user'
);

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000c', true);
select throws_ok(
  $$ insert into public.social_profiles (username) values ('guest') $$,
  '42501', null,
  'A guest makes no profile'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('profile-photos', '00000000-0000-0000-0000-00000000000c/1.jpg') $$,
  '42501', null,
  'A guest uploads no photo'
);

select set_config('role', 'anon', true), set_config('request.jwt.claims', '{"role": "anon"}', true);
select throws_ok(
  $$ select public.username_available('kaan') $$,
  '42501', null,
  'Anon cannot check usernames'
);

-- save_profile writes the name and the social profile together, as the caller.
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b');
select lives_ok(
  $$ select public.save_profile(true, 'Elif', 'elif', 'Runs') $$,
  'A user with an account saves the name and the social profile in one go'
);
select is(
  (select display_name || ' ' || s.username from public.profiles p
   join public.social_profiles s using (user_id)),
  'Elif elif',
  'and both are saved'
);
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000c', true);
select throws_ok(
  $$ select public.save_profile(true, 'Guest', 'guest') $$,
  '42501', null,
  'A guest saving a social profile is refused'
);
select lives_ok(
  $$ select public.save_profile(false, 'Guest') $$,
  'A guest saves the name alone'
);

select * from finish();
rollback;

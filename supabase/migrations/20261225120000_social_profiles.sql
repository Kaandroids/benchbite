-- The profile friends see (#973, ADR 0236): a username, a line about the user and a photo, beside
-- the name of profiles.display_name. It is a table of its own, apart from profiles, which holds
-- health data (sex, birth year, height) that no friend may read. Until friends exist (#821) each
-- user reads only their own; guests have none, as friends need an account.

create table public.social_profiles (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  -- Unique and shown to friends, but not searchable: friends are added by code or link alone.
  -- Lower case, 3 to 20 letters, digits, "_" and ".", with no dot at either end or two in a row.
  username text unique check (
    username ~ '^[a-z0-9_.]{3,20}$' and username !~ '^\.|\.$|\.\.'
  ),
  -- Line breaks are allowed, other control characters not.
  about text check (
    about = btrim(about)
    and char_length(about) between 1 and 150
    and about !~ '[\x01-\x09\x0b-\x1f\x7f]'
  ),
  -- A JPEG in the user's folder of profile-photos.
  photo_path text check (photo_path ~ ('^' || user_id::text || '/[0-9a-f-]{36}\.jpg$')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger social_profiles_updated_at
  before update on public.social_profiles
  for each row execute procedure extensions.moddatetime(updated_at);

alter table public.social_profiles enable row level security;

create policy "Users read their own social profile"
  on public.social_profiles for select to authenticated
  using ((select auth.uid()) = user_id);

-- A guest's token says so in is_anonymous; signing up keeps the user and turns it false.
create policy "Users with an account create their social profile"
  on public.social_profiles for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false)
  );

create policy "Users with an account change their social profile"
  on public.social_profiles for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false)
  );

revoke all on public.social_profiles from anon, authenticated;
grant select on public.social_profiles to authenticated;
grant insert (username, about, photo_path) on public.social_profiles to authenticated;
grant update (username, about, photo_path) on public.social_profiles to authenticated;

-- Saves the name and, for an account, the social profile, in one go (#973): the photo is uploaded
-- before, and its path given here. It runs as the caller, so the policies and grants above decide:
-- a guest saving a social profile is refused, and a username taken in between too (23505).
-- What is left out is null, as a name removed or a profile without a photo.
create function public.save_profile(
  with_social boolean,
  name text default null,
  username text default null,
  about text default null,
  photo_path text default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.profiles p set display_name = save_profile.name
  where p.user_id = (select auth.uid());
  if with_social then
    insert into public.social_profiles (username, about, photo_path)
    values (save_profile.username, save_profile.about, save_profile.photo_path)
    on conflict (user_id) do update
      set username = excluded.username, about = excluded.about, photo_path = excluded.photo_path;
  end if;
end;
$$;

revoke execute on function public.save_profile(boolean, text, text, text, text) from public, anon;
grant execute on function public.save_profile(boolean, text, text, text, text) to authenticated;

-- Whether a username is free for the caller, checked as they type. It reads every profile, which
-- the policies hide, so it runs as its owner and says only yes or no; it takes the username as
-- typed, in any case.
create function public.username_available(username text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1 from public.social_profiles p
    where p.username = lower(btrim(username_available.username))
      and p.user_id <> (select auth.uid())
  );
$$;

revoke execute on function public.username_available(text) from public, anon;
grant execute on function public.username_available(text) to authenticated;

-- The photos, kept as "<user id>/<uuid>.jpg" and shown through short-lived signed URLs. Each user
-- reads, uploads and removes only their own folder, and a guest uploads none. Photos sit directly in
-- the folder, as the app writes them and as deleting a user removes them, and a token that outlives
-- its user uploads none, as nothing would ever remove the file: as the photos of exercises
-- (ADR 0027, 20261106110000_let_nothing_stop_deleting_a_user.sql). JPEG only, at most 1 MB; the
-- app sends them far smaller.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-photos', 'profile-photos', false, 1048576, array['image/jpeg']);

-- At most 3 photos in a folder: the one the profile names, the new one uploaded
-- before the old is removed, and room for one a failed removal left behind. So no one fills the
-- bucket by calling Storage directly.
create function public.can_upload_profile_photo()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
begin
  if not exists (select 1 from auth.users u where u.id = caller_id) then
    return false;
  end if;
  perform public.lock_user_limits(caller_id);
  return (
    select count(*) from storage.objects o
    where o.bucket_id = 'profile-photos' and o.name like caller_id::text || '/%'
  ) < 3;
end;
$$;

revoke execute on function public.can_upload_profile_photo() from public, anon;
grant execute on function public.can_upload_profile_photo() to authenticated;

create policy "Users read their own profile photos"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "Users with an account upload their own profile photos"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and cardinality(storage.foldername(name)) = 1
    and not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false)
    and public.can_upload_profile_photo()
  );

create policy "Users delete their own profile photos"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- As before (20261221120000_coach_answer_reports.sql), with the social profile.
create or replace function public.export_tables()
returns table (name text, order_by text)
language sql
immutable
set search_path = ''
as $$
  values
    ('profiles', 'user_id'),
    ('social_profiles', 'user_id'),
    ('goals', 'user_id'),
    ('weight_entries', 'measured_on'),
    ('body_measurements', 'measured_on'),
    ('own_nutrition_targets', 'user_id'),
    ('day_nutrition_targets', 'day'),
    ('applied_plans', 'user_id'),
    ('workouts', 'id'),
    ('workout_exercises', 'id'),
    ('workout_alternatives', 'id'),
    ('workout_moves', 'id'),
    ('planned_days', 'day'),
    ('planned_days_kept', 'user_id'),
    ('workout_logs', 'id'),
    ('logged_sets', 'id'),
    ('outside_workouts', 'started_at'),
    ('meal_entries', 'id'),
    ('water_days', 'day'),
    ('step_days', 'day'),
    ('streak_days', 'day'),
    ('user_streaks', 'user_id'),
    ('custom_foods', 'id'),
    ('favourite_foods', 'id'),
    ('coach_notes', 'id'),
    ('coach_meal_cards', 'id'),
    ('coach_proposals', 'id'),
    ('coach_answer_reports', 'id'),
    ('health_data_consents', 'id'),
    ('health_data_consent_withdrawals', 'id'),
    ('ai_consents', 'id'),
    ('ai_consent_withdrawals', 'id'),
    ('ai_usage', 'created_at'),
    ('health_app_consents', 'id'),
    ('health_app_consent_withdrawals', 'id'),
    ('assistant_consents', 'id'),
    ('assistant_consent_withdrawals', 'id'),
    ('terms_acceptances', 'id'),
    ('subscriptions', 'user_id'),
    ('trials', 'id'),
    ('password_changes', 'changed_at');
$$;

-- As before (20261124140000_export_ai_usage_and_media.sql), with the profile photos.
create or replace function public.export_buckets()
returns setof text
language sql
immutable
set search_path = ''
as $$
  values ('coach-media'), ('exercise-photos'), ('profile-photos');
$$;

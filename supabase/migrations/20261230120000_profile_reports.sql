-- Reporting profiles, and removing what breaks the rules (#970, ADR 0240). The only content users
-- show each other in Friends v1 is the profile: a photo, a name, a username and an about text. A
-- report keeps the profile as it was, and support is emailed about it; what support removes is
-- kept with its reason, and its owner is emailed why. Both are kept for 180 days.
--
-- Errors (ADR 0068):
--   BB080  the profile is not one the caller may see

create type public.profile_report_reason as enum (
  'photo', 'text', 'impersonation', 'spam', 'other'
);

-- A report, with the profile as the reporter saw it: the owner may change it before it is read. The
-- reporter's id goes when their account does, the report stays; the reported's goes with theirs.
create table public.profile_reports (
  id bigint generated always as identity primary key,
  -- The reporter.
  user_id uuid references auth.users (id) on delete set null,
  reported_id uuid not null references auth.users (id) on delete cascade,
  reason public.profile_report_reason not null,
  name text,
  username text,
  about text,
  photo_path text,
  created_at timestamptz not null default now()
);

create index profile_reports_user_id_idx on public.profile_reports (user_id);
create index profile_reports_reported_id_idx on public.profile_reports (reported_id);
create index profile_reports_created_at_idx on public.profile_reports (created_at);

-- What was removed from a profile, why, and for the photo its path, which send-profile-removal
-- deletes from Storage. The owner's id is user_id, so that an access request covers it.
create table public.profile_removals (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  parts text[] not null check (
    cardinality(parts) > 0 and parts <@ array['photo', 'about', 'name', 'username']
  ),
  reason public.profile_report_reason not null,
  -- Support's own words to the owner, if any, in the email as written.
  note text check (char_length(note) <= 500 and length(trim(note)) > 0),
  photo_path text,
  created_at timestamptz not null default now()
);

create index profile_removals_user_id_idx on public.profile_removals (user_id);
create index profile_removals_created_at_idx on public.profile_removals (created_at);

-- Neither is read nor written by users: reports are made through report_profile(), removals by
-- support in the SQL editor, and both are read there and by the Edge Functions with the service role.
alter table public.profile_reports enable row level security;
alter table public.profile_removals enable row level security;
revoke all on public.profile_reports, public.profile_removals from anon, authenticated;

-- Reports a profile the caller may see (BB080 otherwise), as it is now, and blocks its owner too
-- when asked. A profile is reported once a day by the same reporter, and a reporter sends at most
-- ten reports a day: more are taken as sent and dropped, so that no one floods support. Returns
-- whether a report was kept.
create function public.report_profile(
  reported uuid,
  reason public.profile_report_reason,
  also_block boolean default false
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  caller_id uuid := public.friends_caller();
  kept boolean := false;
begin
  if reported is null or reported = caller_id
    or not coalesce(public.can_see_profile(reported), false) then
    raise exception 'Not a profile the caller may see' using errcode = 'BB080';
  end if;
  perform public.lock_user_limits(caller_id);
  if not exists (
    select 1 from public.profile_reports r
    where r.user_id = caller_id and r.reported_id = reported
      and r.created_at > now() - interval '1 day'
  ) and (
    select count(*) from public.profile_reports r
    where r.user_id = caller_id and r.created_at > now() - interval '1 day'
  ) < 10 then
    insert into public.profile_reports (user_id, reported_id, reason, name, username, about, photo_path)
    select caller_id, reported, report_profile.reason, p.display_name, s.username, s.about,
      s.photo_path
    from (select reported as id) o
    left join public.profiles p on p.user_id = o.id
    left join public.social_profiles s on s.user_id = o.id;
    kept := true;
  end if;
  if also_block then
    perform public.block_user(reported);
  end if;
  return kept;
end;
$$;

revoke execute on function public.report_profile(uuid, public.profile_report_reason, boolean)
  from public, anon;
grant execute on function public.report_profile(uuid, public.profile_report_reason, boolean)
  to authenticated;

-- Removes parts of a profile that break the rules, for support in the SQL editor: 'photo', 'about',
-- 'name' and 'username', for one of the report reasons, with a note to the owner if support likes.
-- The owner is emailed what was removed and why (send-profile-removal), which also deletes the
-- photo from Storage. Returns the removal's id.
create function public.remove_profile_content(
  target uuid,
  parts text[],
  reason public.profile_report_reason,
  note text default null
)
returns bigint
language plpgsql
volatile
set search_path = ''
as $$
declare
  removed_photo text;
  removal_id bigint;
begin
  -- Locked, so that a photo the owner saves meanwhile is not emptied unseen in place of this one.
  select s.photo_path into removed_photo
  from public.social_profiles s where s.user_id = target
  for update;
  insert into public.profile_removals (user_id, parts, reason, note, photo_path)
  values (
    target, parts, remove_profile_content.reason, remove_profile_content.note,
    case when 'photo' = any (parts) then removed_photo end
  )
  returning id into removal_id;
  update public.social_profiles s set
    photo_path = case when 'photo' = any (parts) then null else s.photo_path end,
    about = case when 'about' = any (parts) then null else s.about end,
    username = case when 'username' = any (parts) then null else s.username end
  where s.user_id = target;
  if 'name' = any (parts) then
    update public.profiles p set display_name = null where p.user_id = target;
  end if;
  return removal_id;
end;
$$;

revoke execute on function
  public.remove_profile_content(uuid, text[], public.profile_report_reason, text)
from public, anon, authenticated, service_role;

-- Asks send-profile-report to email support about a new report, and send-profile-removal to email
-- the owner about a removal, through call_scheduled_function() (ADR 0131), once committed. Nothing
-- here may stop either: without the keys, or on any failure, it warns and the row is kept.
create function public.request_profile_report_email()
returns trigger
language plpgsql
-- Reads Vault and queues the request, which the caller's role may not.
security definer
set search_path = ''
as $$
begin
  perform public.call_scheduled_function(
    'send-profile-report', jsonb_build_object('reportId', new.id), 10000
  );
  return new;
exception when others then
  raise warning 'send-profile-report is not called: %', sqlerrm;
  return new;
end;
$$;

create function public.request_profile_removal_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.call_scheduled_function(
    'send-profile-removal', jsonb_build_object('removalId', new.id), 10000
  );
  return new;
exception when others then
  raise warning 'send-profile-removal is not called: %', sqlerrm;
  return new;
end;
$$;

revoke execute on function public.request_profile_report_email(),
  public.request_profile_removal_email()
from public, anon, authenticated, service_role;

create trigger request_profile_report_email
  after insert on public.profile_reports
  for each row execute function public.request_profile_report_email();

create trigger request_profile_removal_email
  after insert on public.profile_removals
  for each row execute function public.request_profile_removal_email();

-- Reports and removals are kept for 180 days, then removed each night.
create function public.remove_old_profile_reports()
returns void
language sql
set search_path = ''
as $$
  delete from public.profile_reports where created_at < now() - interval '180 days';
  delete from public.profile_removals where created_at < now() - interval '180 days';
$$;

revoke execute on function public.remove_old_profile_reports()
  from public, anon, authenticated, service_role;

select cron.schedule(
  'remove-old-profile-reports',
  '40 3 * * *',
  'select public.remove_old_profile_reports()'
);

-- As before (20261229120000_friends_feed.sql), with the reports the user sent and what was removed
-- from their profile: an access request covers both.
create or replace function public.export_tables()
returns table (name text, order_by text)
language sql
immutable
set search_path = ''
as $$
  values
    ('profiles', 'user_id'),
    ('social_profiles', 'user_id'),
    ('friend_codes', 'user_id'),
    ('friend_requests', 'created_at'),
    ('friendships', 'created_at'),
    ('blocks', 'created_at'),
    ('share_defaults', 'scope'),
    ('share_exceptions', 'created_at'),
    ('high_fives', 'created_at'),
    ('friends_consents', 'id'),
    ('friends_consent_withdrawals', 'id'),
    ('profile_reports', 'id'),
    ('profile_removals', 'id'),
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

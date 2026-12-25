-- Friends, added by code or link alone (#821, ADR 0237). Each user with an account has a code to
-- share; whoever enters it sends a request, which the user accepts or declines. Friends see each
-- other's profile (ADR 0236); what else they see is #966. A user can remove a friend, and block a
-- user, who then can send no request again and sees nothing more.
--
-- Clients change nothing here directly: every change is a function below, which checks the caller
-- and keeps both sides in step. Each table has row level security with no policies, so a client
-- reads nothing of it either; friends_overview() says what the caller may know.
--
-- Errors:
--   BB073  the caller has no username yet, which friends need (#973)
--   BB074  the code is the caller's own
--   BB075  too many tries or requests for now
--   BB076  a guest, who needs an account for friends

-- The code each user shares, as in "7Q4F-K2MX": letters and digits that are not mistaken for each
-- other, 8 of them, about 10^12 codes. A renewed code replaces the old one, which then finds no one.
create table public.friend_codes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  code text not null unique check (code ~ '^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$'),
  created_at timestamptz not null default now()
);

-- A request from user_id to friend_id, until it is accepted, declined or cancelled.
create table public.friend_requests (
  user_id uuid not null references auth.users (id) on delete cascade,
  friend_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);

create index friend_requests_friend_id_idx on public.friend_requests (friend_id);

-- A friendship, as two rows, one for each side, so that each user's friends are their rows.
create table public.friendships (
  user_id uuid not null references auth.users (id) on delete cascade,
  friend_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);

create index friendships_friend_id_idx on public.friendships (friend_id);

-- user_id blocked blocked_id. The name is the blocked user's as it was then, which the list of
-- blocked users shows: anyone can be blocked, as one who declined or removed the user, and reading
-- the name as it is now would show it to someone who may no longer see the profile.
create table public.blocks (
  user_id uuid not null references auth.users (id) on delete cascade,
  blocked_id uuid not null references auth.users (id) on delete cascade,
  name text,
  created_at timestamptz not null default now(),
  primary key (user_id, blocked_id),
  check (user_id <> blocked_id)
);

create index blocks_blocked_id_idx on public.blocks (blocked_id);

-- Codes entered that found no one, so that guessing codes is slow.
create table public.friend_code_tries (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  tried_at timestamptz not null default now()
);

create index friend_code_tries_user_id_tried_at_idx on public.friend_code_tries (user_id, tried_at);

-- Requests sent, kept when they are cancelled or declined, so that the limit a day holds.
create table public.friend_request_sends (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  sent_at timestamptz not null default now()
);

create index friend_request_sends_user_id_sent_at_idx
  on public.friend_request_sends (user_id, sent_at);

-- The tries and sends look back an hour and a day; older rows are removed each night, as those of
-- contact messages (20261128210000_contact_message_limits.sql).
create function public.remove_old_friend_limit_rows()
returns void
language sql
set search_path = ''
as $$
  delete from public.friend_code_tries where tried_at < now() - interval '2 days';
  delete from public.friend_request_sends where sent_at < now() - interval '2 days';
$$;

revoke execute on function public.remove_old_friend_limit_rows()
  from public, anon, authenticated, service_role;

select cron.schedule(
  'remove-old-friend-limit-rows',
  '35 3 * * *',
  'select public.remove_old_friend_limit_rows()'
);

alter table public.friend_codes enable row level security;
alter table public.friend_requests enable row level security;
alter table public.friendships enable row level security;
alter table public.blocks enable row level security;
alter table public.friend_code_tries enable row level security;
alter table public.friend_request_sends enable row level security;

revoke all on public.friend_codes, public.friend_requests, public.friendships, public.blocks,
  public.friend_code_tries, public.friend_request_sends from anon, authenticated;

-- The caller, refused unless they have an account (BB076).
create function public.friends_caller()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
begin
  if caller_id is null
    or coalesce((select u.is_anonymous from auth.users u where u.id = caller_id), true) then
    raise exception 'Friends need an account' using errcode = 'BB076';
  end if;
  return caller_id;
end;
$$;

revoke execute on function public.friends_caller() from public, anon, authenticated;

-- Whether either of two users blocked the other.
create function public.is_blocked_between(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.blocks k
    where (k.user_id = a and k.blocked_id = b) or (k.user_id = b and k.blocked_id = a)
  );
$$;

revoke execute on function public.is_blocked_between(uuid, uuid) from public, anon, authenticated;

-- Whether the caller may see the profile of `owner`: their own, a friend's, or that of someone a
-- request stands between, as screen 7 shows who asks.
create function public.can_see_profile(owner uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select owner = (select auth.uid())
    or exists (
      select 1 from public.friendships f
      where f.user_id = (select auth.uid()) and f.friend_id = owner
    )
    or exists (
      select 1 from public.friend_requests r
      where (r.user_id = (select auth.uid()) and r.friend_id = owner)
        or (r.user_id = owner and r.friend_id = (select auth.uid()))
    );
$$;

revoke execute on function public.can_see_profile(uuid) from public, anon;
grant execute on function public.can_see_profile(uuid) to authenticated;

-- Friends, and those a request stands between, read each other's profile and photo.
drop policy "Users read their own social profile" on public.social_profiles;
create policy "Users read the social profiles they may see"
  on public.social_profiles for select to authenticated
  using (public.can_see_profile(user_id));

drop policy "Users read their own profile photos" on storage.objects;
create policy "Users read the profile photos they may see"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'profile-photos'
    and cardinality(storage.foldername(name)) = 1
    and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    and public.can_see_profile(((storage.foldername(name))[1])::uuid)
  );

-- A new code of 8 characters from the alphabet of friend_codes, as "7Q4F-K2MX".
create function public.new_friend_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  code text := '';
begin
  for i in 1..8 loop
    code := code || substr(alphabet, 1 + (get_byte(extensions.gen_random_bytes(1), 0) % 32), 1);
    if i = 4 then
      code := code || '-';
    end if;
  end loop;
  return code;
end;
$$;

revoke execute on function public.new_friend_code() from public, anon, authenticated;

-- Gives the caller a new code in place of the one they have, if any, and returns it.
create function public.replace_friend_code(caller_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  code text;
begin
  loop
    code := public.new_friend_code();
    begin
      insert into public.friend_codes (user_id, code) values (caller_id, code)
      on conflict (user_id) do update set code = excluded.code, created_at = now();
      return code;
    exception when unique_violation then
      -- Another user has it already: one in about 10^12, so try another.
    end;
  end loop;
end;
$$;

revoke execute on function public.replace_friend_code(uuid) from public, anon, authenticated;

-- Refuses a caller without a username (BB073): friends know each other by it, so a user sets one
-- up first, as screen 7b asks.
create function public.require_username(caller_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.social_profiles s where s.user_id = caller_id and s.username is not null
  ) then
    raise exception 'Set up a username first' using errcode = 'BB073';
  end if;
end;
$$;

revoke execute on function public.require_username(uuid) from public, anon, authenticated;

-- The caller's code, made the first time. Two first calls at once make one code: the second keeps
-- the first one's, so both return the code that is stored.
create function public.my_friend_code()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  caller_id uuid := public.friends_caller();
  code text;
begin
  perform public.require_username(caller_id);
  select c.code into code from public.friend_codes c where c.user_id = caller_id;
  while code is null loop
    begin
      insert into public.friend_codes (user_id, code) values (caller_id, public.new_friend_code())
      on conflict (user_id) do nothing;
    exception when unique_violation then
      -- Another user has the new code: one in about 10^12, so try another.
    end;
    select c.code into code from public.friend_codes c where c.user_id = caller_id;
  end loop;
  return code;
end;
$$;

revoke execute on function public.my_friend_code() from public, anon;
grant execute on function public.my_friend_code() to authenticated;

-- Replaces the caller's code, so that the old code and link find no one. Friends and requests stay.
create function public.renew_friend_code()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  caller_id uuid := public.friends_caller();
begin
  perform public.require_username(caller_id);
  return public.replace_friend_code(caller_id);
end;
$$;

revoke execute on function public.renew_friend_code() from public, anon;
grant execute on function public.renew_friend_code() to authenticated;

-- Holds the pair of two users until the transaction ends, so that a request, an accept and a block
-- between them do not cross: a request racing a block would stand beside it.
create function public.lock_pair(a uuid, b uuid)
returns void
language sql
volatile
set search_path = ''
as $$
  select pg_advisory_xact_lock(
    hashtextextended('friends:' || least(a, b)::text || ':' || greatest(a, b)::text, 0)
  );
$$;

revoke execute on function public.lock_pair(uuid, uuid) from public, anon, authenticated;

-- Sends a request to the owner of a code, typed in any case and with or without the dash. Returns
-- 'sent'; 'friends' when they were friends already or had asked the caller first, which this
-- accepts; or 'unknown' for a code that finds no one the caller may ask, as one renewed or of a
-- user either blocked, so that a block is not told. Each unknown code counts as a try, kept as the
-- call returns rather than undone by an error: 20 an hour are allowed, and 50 requests a day,
-- counted as sent even when cancelled or declined later (BB075).
create function public.send_friend_request(code text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  caller_id uuid := public.friends_caller();
  typed text := upper(regexp_replace(coalesce(code, ''), '[^0-9A-Za-z]', '', 'g'));
  owner_id uuid;
begin
  perform public.require_username(caller_id);
  perform public.lock_user_limits(caller_id);
  if (
    select count(*) from public.friend_code_tries t
    where t.user_id = caller_id and t.tried_at > now() - interval '1 hour'
  ) >= 20
  or (
    select count(*) from public.friend_request_sends r
    where r.user_id = caller_id and r.sent_at > now() - interval '1 day'
  ) >= 50 then
    raise exception 'Too many tries for now' using errcode = 'BB075';
  end if;

  select c.user_id into owner_id from public.friend_codes c
  where char_length(typed) = 8 and c.code = left(typed, 4) || '-' || right(typed, 4);
  if owner_id = caller_id then
    raise exception 'This is the caller''s own code' using errcode = 'BB074';
  end if;
  if owner_id is not null then
    perform public.lock_pair(caller_id, owner_id);
  end if;
  if owner_id is null or public.is_blocked_between(caller_id, owner_id) then
    insert into public.friend_code_tries (user_id) values (caller_id);
    return 'unknown';
  end if;

  if exists (
    select 1 from public.friendships f where f.user_id = caller_id and f.friend_id = owner_id
  ) then
    return 'friends';
  end if;
  if exists (
    select 1 from public.friend_requests r where r.user_id = owner_id and r.friend_id = caller_id
  ) then
    perform public.make_friends(caller_id, owner_id);
    return 'friends';
  end if;
  insert into public.friend_requests (user_id, friend_id) values (caller_id, owner_id)
  on conflict do nothing;
  if found then
    insert into public.friend_request_sends (user_id) values (caller_id);
  end if;
  return 'sent';
end;
$$;

revoke execute on function public.send_friend_request(text) from public, anon;
grant execute on function public.send_friend_request(text) to authenticated;

-- Makes two users friends and removes the requests between them.
create function public.make_friends(a uuid, b uuid)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  delete from public.friend_requests r
  where (r.user_id = a and r.friend_id = b) or (r.user_id = b and r.friend_id = a);
  insert into public.friendships (user_id, friend_id) values (a, b), (b, a)
  on conflict do nothing;
$$;

revoke execute on function public.make_friends(uuid, uuid) from public, anon, authenticated;

-- Removes the friendship and the requests between two users, either way.
create function public.end_friendship(a uuid, b uuid)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  delete from public.friendships f
  where (f.user_id = a and f.friend_id = b) or (f.user_id = b and f.friend_id = a);
  delete from public.friend_requests r
  where (r.user_id = a and r.friend_id = b) or (r.user_id = b and r.friend_id = a);
$$;

revoke execute on function public.end_friendship(uuid, uuid) from public, anon, authenticated;

-- Accepts the request `requester` sent the caller. One that is gone, as cancelled meanwhile,
-- changes nothing; false says so.
create function public.accept_friend_request(requester uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  caller_id uuid := public.friends_caller();
begin
  perform public.lock_pair(caller_id, requester);
  delete from public.friend_requests r where r.user_id = requester and r.friend_id = caller_id;
  if not found then
    return false;
  end if;
  perform public.make_friends(caller_id, requester);
  return true;
end;
$$;

-- Declines the request `requester` sent the caller; they are not told.
create function public.decline_friend_request(requester uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  caller_id uuid := public.friends_caller();
begin
  delete from public.friend_requests r where r.user_id = requester and r.friend_id = caller_id;
end;
$$;

-- Cancels a request the caller sent.
create function public.cancel_friend_request(friend uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  caller_id uuid := public.friends_caller();
begin
  delete from public.friend_requests r where r.user_id = caller_id and r.friend_id = friend;
end;
$$;

-- Ends a friendship, for both; the friend is not told.
create function public.remove_friend(friend uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  caller_id uuid := public.friends_caller();
begin
  perform public.end_friendship(caller_id, friend);
end;
$$;

-- Blocks a user: the friendship and the requests between them end, and neither can send the other
-- a request while it lasts. They are not told.
create function public.block_user(blocked uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  caller_id uuid := public.friends_caller();
begin
  if blocked = caller_id or not exists (select 1 from auth.users u where u.id = blocked) then
    return;
  end if;
  perform public.lock_pair(caller_id, blocked);
  perform public.end_friendship(caller_id, blocked);
  insert into public.blocks (user_id, blocked_id, name)
  values (
    caller_id, blocked, (select p.display_name from public.profiles p where p.user_id = blocked)
  )
  on conflict do nothing;
end;
$$;

-- Ends a block the caller made; it makes no friends again.
create function public.unblock_user(blocked uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  caller_id uuid := public.friends_caller();
begin
  delete from public.blocks k where k.user_id = caller_id and k.blocked_id = blocked;
end;
$$;

revoke execute on function public.accept_friend_request(uuid), public.decline_friend_request(uuid),
  public.cancel_friend_request(uuid), public.remove_friend(uuid), public.block_user(uuid),
  public.unblock_user(uuid)
from public, anon;
grant execute on function public.accept_friend_request(uuid), public.decline_friend_request(uuid),
  public.cancel_friend_request(uuid), public.remove_friend(uuid), public.block_user(uuid),
  public.unblock_user(uuid)
to authenticated;

-- What the caller sees of a user: their id, name, username and photo, and since when the row that
-- names them was made.
create function public.friend_card(person uuid, since timestamptz)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'userId', person,
    'name', (select p.display_name from public.profiles p where p.user_id = person),
    'username', s.username,
    'photoPath', s.photo_path,
    'since', since
  )
  from (select 1) one
  left join public.social_profiles s on s.user_id = person;
$$;

revoke execute on function public.friend_card(uuid, timestamptz) from public, anon, authenticated;

-- The caller's friends, the requests sent to them and by them, and whom they blocked, the newest
-- first: what screens 7 and 9 show. A blocked user is shown by the name they had when blocked.
create function public.friends_overview()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with caller as (select public.friends_caller() as id)
  select jsonb_build_object(
    'friends', coalesce((
      select jsonb_agg(public.friend_card(f.friend_id, f.created_at) order by f.created_at desc)
      from public.friendships f, caller where f.user_id = caller.id
    ), '[]'),
    'received', coalesce((
      select jsonb_agg(public.friend_card(r.user_id, r.created_at) order by r.created_at desc)
      from public.friend_requests r, caller where r.friend_id = caller.id
    ), '[]'),
    'sent', coalesce((
      select jsonb_agg(public.friend_card(r.friend_id, r.created_at) order by r.created_at desc)
      from public.friend_requests r, caller where r.user_id = caller.id
    ), '[]'),
    'blocked', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'userId', k.blocked_id,
          'name', k.name,
          'since', k.created_at
        ) order by k.created_at desc
      )
      from public.blocks k, caller where k.user_id = caller.id
    ), '[]')
  );
$$;

revoke execute on function public.friends_overview() from public, anon;
grant execute on function public.friends_overview() to authenticated;

-- As before (20261128210000_contact_message_limits.sql), with the tries of friend codes and the
-- requests sent: the service's own guard against guessing and spam, not the user's data.
create or replace function public.export_left_out()
returns setof text
language sql
immutable
set search_path = ''
as $$
  values
    ('account_deletion_codes'), ('account_deletion_links'), ('account_deletion_tries'),
    ('consent_withdrawal_links'), ('data_export_links'), ('ai_calls_in_flight'),
    ('coach_media_deletions'), ('coach_stops'), ('removed_meal_entries'), ('data_export_runs'),
    ('auth_email_sends'), ('contact_message_sends'), ('friend_code_tries'),
    ('friend_request_sends');
$$;

-- As before (20261225120000_social_profiles.sql), with the user's code, requests, friends and
-- blocks: an access request covers them.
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

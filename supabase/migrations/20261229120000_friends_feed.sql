-- The Friends feed (#967, ADR 0239): friends' finished workouts and their meals of a day with the
-- water, each only while the friend shares it (shares(), ADR 0238), the newest first, in pages;
-- high fives on them; and what is new since the user last looked, for the card on Today.
--
-- An entry is known by a key: 'workout:<log id>', or 'meals:<day>:<meal>' of its owner. Records
-- and streak milestones come later (#983).
--
-- Errors:
--   BB079  the entry is not one the caller may see

-- When each workout log arrived on the server. A log's own times come from the phone or watch,
-- which may send it long after it ended (ADR 0178), so what is new on the feed is counted by this.
-- Logs from before keep their end as their arrival.
alter table public.workout_logs add column created_at timestamptz default now();
update public.workout_logs set created_at = finished_at;
alter table public.workout_logs alter column created_at set not null;

-- A high five, by user_id on an entry of owner_id.
create table public.high_fives (
  user_id uuid not null references auth.users (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  entry_key text not null check (
    entry_key ~ '^workout:[0-9]+$'
    or entry_key ~ '^meals:\d{4}-\d{2}-\d{2}:(breakfast|lunch|dinner|snack)$'
  ),
  created_at timestamptz not null default now(),
  primary key (user_id, owner_id, entry_key),
  check (user_id <> owner_id)
);

create index high_fives_owner_id_idx on public.high_fives (owner_id, created_at desc);

-- When the user last looked at the feed, which the card on Today counts the new entries from.
create table public.feed_seen (
  user_id uuid primary key references auth.users (id) on delete cascade,
  seen_at timestamptz not null default now()
);

alter table public.high_fives enable row level security;
alter table public.feed_seen enable row level security;

-- Clients change and read these through the functions below, as friends (ADR 0237).
revoke all on public.high_fives, public.feed_seen from anon, authenticated;

-- The entries of the caller's friends that the caller may see, with the friend who made each.
-- feed_summary() reads who trained today the same way, from the logs by their index: a change to
-- which workouts show here changes it too.
-- Meals are an entry for each meal of a day, at the time its last food was logged, with the day's
-- water.
create function public.friend_entries(caller_id uuid)
returns table (
  owner_id uuid,
  entry_key text,
  at timestamptz,
  -- When the entry reached the server, which what is new is counted by.
  arrived_at timestamptz,
  details jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  with friends as (
    select f.friend_id, public.shared_scopes(f.friend_id, caller_id) as scopes
    from public.friendships f
    where f.user_id = caller_id
  )
  select l.user_id, 'workout:' || l.id, l.finished_at, l.created_at, jsonb_build_object(
    'kind', 'workout',
    'name', l.name,
    'minutes', round(extract(epoch from l.finished_at - l.started_at) / 60),
    'liftedKg', coalesce((
      select round(sum(s.weight_kg * s.reps)) from public.logged_sets s
      where s.log_id = l.id and s.weight_kg is not null and s.reps is not null
    ), 0),
    'sets', (select count(*) from public.logged_sets s where s.log_id = l.id)
  )
  from friends fr
  join public.workout_logs l on l.user_id = fr.friend_id
  where 'workouts' = any (fr.scopes)
  union all
  select m.user_id, 'meals:' || m.day || ':' || m.meal, m.at, m.at, jsonb_build_object(
    'kind', 'meals',
    'day', m.day,
    'meal', m.meal,
    'entries', m.entries,
    'kcal', case when 'meal_nutrition' = any (fr.scopes) then m.kcal end,
    'waterMl', coalesce((
      select w.ml from public.water_days w where w.user_id = m.user_id and w.day = m.day
    ), 0)
  )
  from friends fr
  join lateral (
    select e.user_id, e.day, e.meal, max(e.created_at) as at, count(*)::int as entries,
      round(sum(e.kcal))::int as kcal
    from public.meal_entries e
    where e.user_id = fr.friend_id
    group by e.user_id, e.day, e.meal
  ) m on true
  where 'meals' = any (fr.scopes);
$$;

revoke execute on function public.friend_entries(uuid) from public, anon, authenticated;

-- An entry as the screens show it: its key and time, its friend, and what it holds.
create function public.feed_entry(owner uuid, entry_key text, at timestamptz, details jsonb)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'key', entry_key,
    'at', at,
    'friend', public.friend_card(owner, null)
  ) || details;
$$;

revoke execute on function public.feed_entry(uuid, text, timestamptz, jsonb)
  from public, anon, authenticated;

-- A page of the feed, the newest first: the entries after the last one shown, known by its time
-- and key (all, when null), each with its high fives, `page_size` at most (1 to 50). Entries of
-- the same time keep their place by key, so none is skipped between pages.
create function public.friends_feed(
  before_at timestamptz default null,
  before_key text default null,
  page_size integer default 20
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with caller as (select public.friends_caller() as id),
  page as (
    select e.* from caller, public.friend_entries(caller.id) e
    where before_at is null or (e.at, e.entry_key) < (before_at, coalesce(before_key, ''))
    order by e.at desc, e.entry_key desc
    limit least(greatest(page_size, 1), 50)
  )
  select coalesce(jsonb_agg(
    public.feed_entry(p.owner_id, p.entry_key, p.at, p.details) || jsonb_build_object(
      'highFives', (
        select count(*) from public.high_fives h
        where h.owner_id = p.owner_id and h.entry_key = p.entry_key
      ),
      'myHighFive', exists (
        select 1 from public.high_fives h, caller
        where h.user_id = caller.id and h.owner_id = p.owner_id and h.entry_key = p.entry_key
      )
    )
    order by p.at desc, p.entry_key desc
  ), '[]')
  from page p;
$$;

revoke execute on function public.friends_feed(timestamptz, text, integer) from public, anon;
grant execute on function public.friends_feed(timestamptz, text, integer) to authenticated;

-- Gives a high five on an entry of a friend the caller may see (BB079 otherwise), or takes it back.
create function public.set_high_five(owner uuid, entry_key text, given boolean)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  caller_id uuid := public.friends_caller();
begin
  if not given then
    delete from public.high_fives h
    where h.user_id = caller_id and h.owner_id = owner and h.entry_key = set_high_five.entry_key;
    return;
  end if;
  perform public.lock_pair(caller_id, owner);
  if not exists (
    select 1 from public.friend_entries(caller_id) e
    where e.owner_id = owner and e.entry_key = set_high_five.entry_key
  ) then
    raise exception 'Not an entry the caller may see' using errcode = 'BB079';
  end if;
  insert into public.high_fives (user_id, owner_id, entry_key)
  values (caller_id, owner, set_high_five.entry_key)
  on conflict do nothing;
end;
$$;

revoke execute on function public.set_high_five(uuid, text, boolean) from public, anon;
grant execute on function public.set_high_five(uuid, text, boolean) to authenticated;

-- The high fives the caller got from friends, the newest first (screen 5), with the entry each was
-- on, as far as the key tells it.
create function public.my_high_fives(page_size integer default 50)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with caller as (select public.friends_caller() as id)
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'key', h.entry_key,
      'at', h.created_at,
      'friend', public.friend_card(h.user_id, h.created_at),
      'workoutName', (
        select l.name from public.workout_logs l
        where h.entry_key like 'workout:%'
          and l.id = split_part(h.entry_key, ':', 2)::bigint and l.user_id = caller.id
      )
    )
    order by h.created_at desc
  ), '[]')
  from caller
  join lateral (
    select * from public.high_fives h
    where h.owner_id = caller.id
      and public.are_friends(caller.id, h.user_id)
    order by h.created_at desc
    limit least(greatest(page_size, 1), 100)
  ) h on true;
$$;

revoke execute on function public.my_high_fives(integer) from public, anon;
grant execute on function public.my_high_fives(integer) to authenticated;

-- What is new for the card on Today (screens 1 and 1b): how many entries came after the caller
-- last looked, the friends who trained on `today`, the latest entry, and the requests waiting.
create function public.feed_summary(today date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with caller as (select public.friends_caller() as id),
  seen as (
    select coalesce(
      (select f.seen_at from public.feed_seen f, caller where f.user_id = caller.id),
      -- Before the first look, the last week is new, not a friend's whole past.
      now() - interval '7 days'
    ) as at
  ),
  entries as (select e.* from caller, public.friend_entries(caller.id) e)
  select jsonb_build_object(
    'friends', (select count(*) from public.friendships f, caller where f.user_id = caller.id),
    'newEntries', (select count(*) from entries, seen where entries.arrived_at > seen.at),
    -- From the friendships, so that each friend's logs of the day are read by their index; the
    -- same workouts friend_entries() shows, which a change there must keep.
    'trainedToday', coalesce((
      select jsonb_agg(public.friend_card(f.friend_id, null))
      from public.friendships f, caller
      where f.user_id = caller.id
        and public.shares(f.friend_id, caller.id, 'workouts')
        and exists (
          select 1 from public.workout_logs l
          where l.user_id = f.friend_id and l.started_on = today
        )
    ), '[]'),
    'latest', (
      select public.feed_entry(e.owner_id, e.entry_key, e.at, e.details)
      from entries e order by e.at desc, e.entry_key desc limit 1
    ),
    'requests', (
      select count(*) from public.friend_requests r, caller where r.friend_id = caller.id
    )
  )
  from caller;
$$;

revoke execute on function public.feed_summary(date) from public, anon;
grant execute on function public.feed_summary(date) to authenticated;

-- Marks the feed as looked at now.
create function public.mark_feed_seen()
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  insert into public.feed_seen (user_id, seen_at) values (public.friends_caller(), now())
  on conflict (user_id) do update set seen_at = excluded.seen_at;
$$;

revoke execute on function public.mark_feed_seen() from public, anon;
grant execute on function public.mark_feed_seen() to authenticated;

-- As before (20261227120000_friend_sharing.sql), and the high fives between the two go too, so
-- that neither keeps the other's.
create or replace function public.end_friendship(a uuid, b uuid)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  select public.lock_pair(a, b);
  delete from public.friendships f
  where (f.user_id = a and f.friend_id = b) or (f.user_id = b and f.friend_id = a);
  delete from public.friend_requests r
  where (r.user_id = a and r.friend_id = b) or (r.user_id = b and r.friend_id = a);
  delete from public.share_exceptions e
  where (e.user_id = a and e.friend_id = b) or (e.user_id = b and e.friend_id = a);
  delete from public.high_fives h
  where (h.user_id = a and h.owner_id = b) or (h.user_id = b and h.owner_id = a);
$$;

-- As before (20261227120000_friend_sharing.sql), with the high fives the user gave.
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

-- As before (20261226120000_friends.sql), with when the user last looked at the feed: the
-- service's own state, not the user's data.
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
    ('friend_request_sends'), ('feed_seen');
$$;

-- What each friend may see (#966, ADR 0238), and the consent to share health data with friends
-- (#975). A user shares scopes of their data: a default for all friends, and exceptions for single
-- friends that share more or less. Nothing is shared until the user turns it on, and nothing can be
-- turned on before the consent, which, withdrawn, turns everything off at once.
--
-- shares(owner, viewer, scope) alone decides whether a viewer may see an owner's data in a scope;
-- every function that returns a friend's data asks it (#966 part 2, #967).
--
-- Errors:
--   BB077  the caller has not given the consent to share health data with friends
--   BB078  the user is not the caller's friend

-- What a user can share. meal_nutrition, the calories and macros of meals, goes only with meals.
create type public.share_scope as enum (
  'workouts', 'records', 'body', 'meals', 'meal_nutrition', 'targets'
);

-- The default for all friends: a row for each scope shared.
create table public.share_defaults (
  user_id uuid not null references auth.users (id) on delete cascade,
  scope public.share_scope not null,
  created_at timestamptz not null default now(),
  primary key (user_id, scope)
);

-- Exceptions for one friend, only where they differ from the default: shared or not.
create table public.share_exceptions (
  user_id uuid not null references auth.users (id) on delete cascade,
  friend_id uuid not null references auth.users (id) on delete cascade,
  scope public.share_scope not null,
  shared boolean not null,
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id, scope)
);

create index share_exceptions_friend_id_idx on public.share_exceptions (friend_id);

-- The consent to share health data with friends, recorded as the other consents are: an entry is
-- never changed, and both go with the user.
create table public.friends_consents (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  consent_version text not null check (length(consent_version) between 1 and 32),
  -- The time of the call, not of its transaction, so that a consent and a withdrawal in one
  -- transaction keep their order.
  granted_at timestamptz not null default clock_timestamp()
);

create index friends_consents_user_id_idx on public.friends_consents (user_id);

create table public.friends_consent_withdrawals (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  withdrawn_at timestamptz not null default clock_timestamp()
);

create index friends_consent_withdrawals_user_id_idx
  on public.friends_consent_withdrawals (user_id);

alter table public.share_defaults enable row level security;
alter table public.share_exceptions enable row level security;
alter table public.friends_consents enable row level security;
alter table public.friends_consent_withdrawals enable row level security;

-- Clients change and read these through the functions below, as friends (ADR 0237).
revoke all on public.share_defaults, public.share_exceptions, public.friends_consents,
  public.friends_consent_withdrawals from anon, authenticated;

-- The version of the consent's text (src/i18n, `friends.consent`), the day it last changed what
-- it asks for. A change to what friends may see raises it here, so that users are asked again.
create function public.friends_consent_version()
returns text
language sql
immutable
set search_path = ''
as $$
  select '2026-12-27';
$$;

revoke execute on function public.friends_consent_version() from public, anon, authenticated;

-- When the user gave the consent of the current version that holds, if they did: the latest one,
-- unless withdrawn after it.
create function public.friends_consent_given_at(person uuid)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select c.granted_at
  from public.friends_consents c
  where c.user_id = person
    and c.consent_version = public.friends_consent_version()
    and not exists (
      select 1 from public.friends_consent_withdrawals w
      where w.user_id = person and w.withdrawn_at >= c.granted_at
    )
  order by c.granted_at desc
  limit 1;
$$;

revoke execute on function public.friends_consent_given_at(uuid) from public, anon, authenticated;

-- Whether `viewer` may see `owner`'s data in `scope`: they are friends, the owner's consent to
-- share with friends holds, and so does their consent to process health data at all, which a
-- withdrawal ends with the data (ADR 0143); and the owner shares the scope with them, by an exception or else the default. The calories and
-- macros of meals go only with the meals.
create function public.shares(owner uuid, viewer uuid, scope public.share_scope)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
      select 1 from public.friendships f where f.user_id = owner and f.friend_id = viewer
    )
    and public.friends_consent_given_at(owner) is not null
    and public.has_health_consent(owner)
    and (scope <> 'meal_nutrition' or public.shares(owner, viewer, 'meals'))
    and coalesce(
      (
        select e.shared from public.share_exceptions e
        where e.user_id = owner and e.friend_id = viewer and e.scope = shares.scope
      ),
      exists (
        select 1 from public.share_defaults d where d.user_id = owner and d.scope = shares.scope
      )
    );
$$;

revoke execute on function public.shares(uuid, uuid, public.share_scope)
  from public, anon, authenticated;

-- The scopes `owner` shares with `viewer`, as shares() decides each.
create function public.shared_scopes(owner uuid, viewer uuid)
returns public.share_scope[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(s order by s), '{}')
  from unnest(enum_range(null::public.share_scope)) s
  where public.shares(owner, viewer, s);
$$;

revoke execute on function public.shared_scopes(uuid, uuid) from public, anon, authenticated;

-- Gives the consent to share health data with friends, in the current version.
create function public.give_friends_consent()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  caller_id uuid := public.friends_caller();
begin
  if public.friends_consent_given_at(caller_id) is null then
    insert into public.friends_consents (user_id, consent_version)
    values (caller_id, public.friends_consent_version());
  end if;
end;
$$;

-- Withdraws the consent: the default and every exception go at once, so friends see nothing more.
-- Friends stay friends, and the user still sees what they share.
create function public.withdraw_friends_consent()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  caller_id uuid := public.friends_caller();
begin
  delete from public.share_defaults d where d.user_id = caller_id;
  delete from public.share_exceptions e where e.user_id = caller_id;
  if public.friends_consent_given_at(caller_id) is not null then
    insert into public.friends_consent_withdrawals (user_id) values (caller_id);
  end if;
end;
$$;

-- Refuses sharing before the consent (BB077).
create function public.require_friends_consent(caller_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.friends_consent_given_at(caller_id) is null then
    raise exception 'Give the consent to share with friends first' using errcode = 'BB077';
  end if;
end;
$$;

revoke execute on function public.require_friends_consent(uuid) from public, anon, authenticated;

-- Turns a scope of the default for all friends on or off. Friends without an exception follow it.
create function public.set_share_default(scope public.share_scope, shared boolean)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  caller_id uuid := public.friends_caller();
begin
  if set_share_default.shared then
    perform public.require_friends_consent(caller_id);
    insert into public.share_defaults (user_id, scope) values (caller_id, set_share_default.scope)
    on conflict do nothing;
  else
    delete from public.share_defaults d
    where d.user_id = caller_id and d.scope = set_share_default.scope;
  end if;
  -- An exception that now says what the default says is no exception any more.
  delete from public.share_exceptions e
  where e.user_id = caller_id and e.scope = set_share_default.scope
    and e.shared = set_share_default.shared;
end;
$$;

-- Shares a scope with one friend, or not, as an exception to the default; null follows the default
-- again. An exception that says what the default says is not kept.
create function public.set_share_exception(
  friend uuid,
  scope public.share_scope,
  shared boolean
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  caller_id uuid := public.friends_caller();
  by_default boolean;
begin
  if not exists (
    select 1 from public.friendships f where f.user_id = caller_id and f.friend_id = friend
  ) then
    raise exception 'Not a friend' using errcode = 'BB078';
  end if;
  by_default := exists (
    select 1 from public.share_defaults d
    where d.user_id = caller_id and d.scope = set_share_exception.scope
  );
  if shared is null or shared = by_default then
    delete from public.share_exceptions e
    where e.user_id = caller_id and e.friend_id = friend and e.scope = set_share_exception.scope;
    return;
  end if;
  if shared then
    perform public.require_friends_consent(caller_id);
  end if;
  insert into public.share_exceptions (user_id, friend_id, scope, shared)
  values (caller_id, friend, set_share_exception.scope, shared)
  on conflict on constraint share_exceptions_pkey do update set shared = excluded.shared;
end;
$$;

-- Lets a friend follow the default again in every scope ("Back to my default").
create function public.reset_share_exceptions(friend uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  caller_id uuid := public.friends_caller();
begin
  delete from public.share_exceptions e where e.user_id = caller_id and e.friend_id = friend;
end;
$$;

revoke execute on function public.give_friends_consent(), public.withdraw_friends_consent(),
  public.set_share_default(public.share_scope, boolean),
  public.set_share_exception(uuid, public.share_scope, boolean),
  public.reset_share_exceptions(uuid)
from public, anon;
grant execute on function public.give_friends_consent(), public.withdraw_friends_consent(),
  public.set_share_default(public.share_scope, boolean),
  public.set_share_exception(uuid, public.share_scope, boolean),
  public.reset_share_exceptions(uuid)
to authenticated;

-- What the caller shares and with whom, as screens 14 and 15 show: when the consent was given, the
-- default, and for each friend their exceptions and what they share with the caller.
create function public.my_sharing()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with caller as (select public.friends_caller() as id)
  select jsonb_build_object(
    'consentGivenAt', public.friends_consent_given_at(caller.id),
    'defaults', coalesce((
      select jsonb_agg(d.scope order by d.scope)
      from public.share_defaults d where d.user_id = caller.id
    ), '[]'),
    'friends', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'userId', f.friend_id,
          'exceptions', coalesce((
            select jsonb_object_agg(e.scope, e.shared)
            from public.share_exceptions e
            where e.user_id = caller.id and e.friend_id = f.friend_id
          ), '{}'),
          'sharesWithMe', to_jsonb(public.shared_scopes(f.friend_id, caller.id))
        )
        order by f.created_at desc
      )
      from public.friendships f where f.user_id = caller.id
    ), '[]')
  )
  from caller;
$$;

revoke execute on function public.my_sharing() from public, anon;
grant execute on function public.my_sharing() to authenticated;

-- As before (20261226120000_friends.sql), and a friendship that ends takes its exceptions with it,
-- both ways, so that a friend added again starts from the default.
create or replace function public.end_friendship(a uuid, b uuid)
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
  delete from public.share_exceptions e
  where (e.user_id = a and e.friend_id = b) or (e.user_id = b and e.friend_id = a);
$$;

-- As before (20261226120000_friends.sql), with what the user shares and their consents to it.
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

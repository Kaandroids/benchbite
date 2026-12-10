-- The consent to connect an AI assistant, recorded as the other consents are (#898, ADR 0217).
-- Its only trace was Auth's grant in auth.oauth_consents, which says neither which text the user
-- agreed to nor, once a connection ends, that it was ever given. A trigger on that table records
-- each consent and each withdrawal, so every way a grant is given or ends is kept: the consent
-- page, the app's Disconnect, and a revocation from anywhere else Auth takes it. Like the other
-- consents, an entry is never changed, and both are deleted with the user.

create table public.assistant_consents (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Auth's OAuth client. No foreign key: the proof outlives a client Auth deletes.
  client_id uuid not null,
  client_name text,
  consent_version text not null check (length(consent_version) between 1 and 32),
  granted_at timestamptz not null default now()
);

create index assistant_consents_user_id_idx on public.assistant_consents (user_id);

create table public.assistant_consent_withdrawals (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id uuid not null,
  client_name text,
  withdrawn_at timestamptz not null default now()
);

create index assistant_consent_withdrawals_user_id_idx
  on public.assistant_consent_withdrawals (user_id);

-- Users read their own; only the trigger below writes them.
alter table public.assistant_consents enable row level security;
alter table public.assistant_consent_withdrawals enable row level security;

create policy "Users read their own assistant consents"
  on public.assistant_consents for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Users read their own assistant consent withdrawals"
  on public.assistant_consent_withdrawals for select to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.assistant_consents, public.assistant_consent_withdrawals
  from anon, authenticated;
grant select on public.assistant_consents, public.assistant_consent_withdrawals
  to authenticated;

-- The version of the consent page's text (website/src/i18n, `connect`), the day it last changed
-- what it asks for. A change to what the page says the assistant can see or do raises it here.
create function public.assistant_consent_version()
returns text
language sql
immutable
set search_path = ''
as $$
  select '2026-12-09';
$$;

revoke execute on function public.assistant_consent_version() from public, anon, authenticated;

-- The client's name as Auth keeps it, cut to a length a proof needs: a client registers itself
-- (dynamic client registration) and names itself, so its name is not to make a grant fail.
create function public.assistant_client_name(client_id uuid)
returns text
language sql
stable
set search_path = ''
as $$
  select left(c.client_name, 200) from auth.oauth_clients c
  where c.id = assistant_client_name.client_id;
$$;

revoke execute on function public.assistant_client_name(uuid) from public, anon, authenticated;

-- Records a grant's consent and its end. Auth writes a grant once per user and client, and gives
-- it again by clearing revoked_at and moving granted_at.
create function public.record_assistant_consent()
returns trigger
language plpgsql
-- Writes the consents, which no caller may, from Auth's own role.
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.revoked_at is null then
      insert into public.assistant_consents
        (user_id, client_id, client_name, consent_version, granted_at)
      values (new.user_id, new.client_id, public.assistant_client_name(new.client_id),
        public.assistant_consent_version(), new.granted_at);
    end if;
  elsif tg_op = 'UPDATE' then
    if old.revoked_at is null and new.revoked_at is not null then
      insert into public.assistant_consent_withdrawals
        (user_id, client_id, client_name, withdrawn_at)
      values (new.user_id, new.client_id, public.assistant_client_name(new.client_id),
        new.revoked_at);
    elsif new.revoked_at is null
      and (old.revoked_at is not null or new.granted_at is distinct from old.granted_at) then
      insert into public.assistant_consents
        (user_id, client_id, client_name, consent_version, granted_at)
      values (new.user_id, new.client_id, public.assistant_client_name(new.client_id),
        public.assistant_consent_version(), new.granted_at);
    end if;
  elsif old.revoked_at is null
    -- Not when the user is being deleted, which deletes the proof with them.
    and exists (select 1 from auth.users u where u.id = old.user_id) then
    insert into public.assistant_consent_withdrawals
      (user_id, client_id, client_name, withdrawn_at)
    values (old.user_id, old.client_id, public.assistant_client_name(old.client_id),
      clock_timestamp());
  end if;
  return null;
end;
$$;

revoke execute on function public.record_assistant_consent() from public, anon, authenticated;

create trigger record_assistant_consent
  after insert or update or delete on auth.oauth_consents
  for each row execute function public.record_assistant_consent();

-- The grants given before this migration, as consents of no recorded text version, with their
-- ends.
insert into public.assistant_consents
  (user_id, client_id, client_name, consent_version, granted_at)
select g.user_id, g.client_id, public.assistant_client_name(g.client_id), 'before-2026-12-10',
  g.granted_at
from auth.oauth_consents g;

insert into public.assistant_consent_withdrawals (user_id, client_id, client_name, withdrawn_at)
select g.user_id, g.client_id, public.assistant_client_name(g.client_id), g.revoked_at
from auth.oauth_consents g
where g.revoked_at is not null;

-- As before (20261207120000_store_purchases.sql), with the assistant consents.
create or replace function public.export_tables()
returns table (name text, order_by text)
language sql
immutable
set search_path = ''
as $$
  values
    ('profiles', 'user_id'),
    ('goals', 'user_id'),
    ('weight_entries', 'measured_on'),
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

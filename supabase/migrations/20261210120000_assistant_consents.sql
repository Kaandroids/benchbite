-- The consent to connect an AI assistant, recorded as the other consents are (#898, ADR 0217).
-- Its only trace was Auth's grant in auth.oauth_consents, which says neither which text the user
-- agreed to nor, once a connection ends, that it was ever given. Triggers on Auth's grants and
-- clients record each consent and each withdrawal, so every way a grant is given or ends is kept:
-- the consent page, the app's Disconnect, a revocation from anywhere else Auth takes it, and a
-- client Auth deletes. Like the other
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

-- Users read their own; only the triggers below write them.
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

-- Records a consent to connect the client, with the text's current version.
create function public.add_assistant_consent(user_id uuid, client_id uuid, granted_at timestamptz)
returns void
language sql
set search_path = ''
as $$
  insert into public.assistant_consents
    (user_id, client_id, client_name, consent_version, granted_at)
  values (add_assistant_consent.user_id, add_assistant_consent.client_id,
    public.assistant_client_name(add_assistant_consent.client_id),
    public.assistant_consent_version(), add_assistant_consent.granted_at);
$$;

revoke execute on function public.add_assistant_consent(uuid, uuid, timestamptz)
  from public, anon, authenticated;

-- Records the end of the consent to connect the client, if it is still open: a client Auth
-- deleted ends it, and its grant may still be revoked or deleted after.
create function public.add_assistant_consent_withdrawal(
  user_id uuid, client_id uuid, withdrawn_at timestamptz
)
returns void
language sql
set search_path = ''
as $$
  insert into public.assistant_consent_withdrawals (user_id, client_id, client_name, withdrawn_at)
  select add_assistant_consent_withdrawal.user_id, add_assistant_consent_withdrawal.client_id,
    public.assistant_client_name(add_assistant_consent_withdrawal.client_id),
    add_assistant_consent_withdrawal.withdrawn_at
  where (
    select max(c.granted_at) from public.assistant_consents c
    where c.user_id = add_assistant_consent_withdrawal.user_id
      and c.client_id = add_assistant_consent_withdrawal.client_id
  ) > coalesce((
    select max(w.withdrawn_at) from public.assistant_consent_withdrawals w
    where w.user_id = add_assistant_consent_withdrawal.user_id
      and w.client_id = add_assistant_consent_withdrawal.client_id
  ), '-infinity');
$$;

revoke execute on function public.add_assistant_consent_withdrawal(uuid, uuid, timestamptz)
  from public, anon, authenticated;

-- Records a grant's consent and its end. Auth writes a grant once per user and client, gives it
-- again by clearing revoked_at and moving granted_at, and ends it by setting revoked_at.
create function public.record_assistant_consent()
returns trigger
language plpgsql
-- Writes the consents, which no caller may, from Auth's own role.
security definer
set search_path = ''
as $$
declare
  given boolean := false;
  ended_at timestamptz;
begin
  if tg_op = 'INSERT' then
    given := new.revoked_at is null;
  elsif tg_op = 'UPDATE' then
    if old.revoked_at is null and new.revoked_at is not null then
      ended_at := new.revoked_at;
    else
      given := new.revoked_at is null
        and (old.revoked_at is not null or new.granted_at is distinct from old.granted_at);
    end if;
  elsif old.revoked_at is null
    -- Not when the user is being deleted, which deletes the proof with them.
    and exists (select 1 from auth.users u where u.id = old.user_id) then
    ended_at := clock_timestamp();
  end if;

  if given then
    perform public.add_assistant_consent(new.user_id, new.client_id, new.granted_at);
  elsif ended_at is not null then
    perform public.add_assistant_consent_withdrawal(
      coalesce(new.user_id, old.user_id), coalesce(new.client_id, old.client_id), ended_at
    );
  end if;
  return null;
end;
$$;

revoke execute on function public.record_assistant_consent() from public, anon, authenticated;

create trigger record_assistant_consent
  after insert or update or delete on auth.oauth_consents
  for each row execute function public.record_assistant_consent();

-- Auth deletes a client by setting deleted_at, and leaves its grants as they are; the assistant
-- then no longer works, nor shows in the app to be disconnected. That ends its consents.
create function public.end_deleted_assistant_consents()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.add_assistant_consent_withdrawal(g.user_id, g.client_id, new.deleted_at)
  from auth.oauth_consents g
  where g.client_id = new.id and g.revoked_at is null;
  return null;
end;
$$;

revoke execute on function public.end_deleted_assistant_consents()
  from public, anon, authenticated;

create trigger end_deleted_assistant_consents
  after update of deleted_at on auth.oauth_clients
  for each row
  when (old.deleted_at is null and new.deleted_at is not null)
  execute function public.end_deleted_assistant_consents();

-- The grants given before this migration, as consents of no recorded text version, with their
-- ends, including the end of a client deleted since. The consents are written here, not by
-- add_assistant_consent(), which takes the text's current version.
insert into public.assistant_consents
  (user_id, client_id, client_name, consent_version, granted_at)
select g.user_id, g.client_id, public.assistant_client_name(g.client_id), 'before-2026-12-10',
  g.granted_at
from auth.oauth_consents g;

select public.add_assistant_consent_withdrawal(g.user_id, g.client_id,
  coalesce(g.revoked_at, c.deleted_at))
from auth.oauth_consents g
join auth.oauth_clients c on c.id = g.client_id
where g.revoked_at is not null or c.deleted_at is not null;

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

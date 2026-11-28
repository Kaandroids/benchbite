-- The messages sent to support from the website's form and the app (ADR 0180), counted so that no
-- one sends many: five a day per sender's address, five an hour and twenty a day per IP, five a day
-- per account. Only the counts are kept, as hashes, for two days; the message goes to support by
-- email and is not stored.

create table public.contact_message_sends (
  id bigint generated always as identity primary key,
  address_hash bytea not null,
  ip_hash bytea,
  user_id uuid references auth.users (id) on delete cascade,
  sent_at timestamptz not null default now()
);

create index on public.contact_message_sends (address_hash, sent_at);
create index on public.contact_message_sends (ip_hash, sent_at);
create index on public.contact_message_sends (user_id, sent_at);

-- Only the Edge Functions, with the service role, reach it, through count_contact_message() and
-- take_back_contact_message().
alter table public.contact_message_sends enable row level security;
revoke all on public.contact_message_sends from anon, authenticated;

-- Counts a message to support from `p_email`, sent from the website by `p_ip_hash` (the IP's
-- SHA-256) or from the app by `p_user_id`. Within the limits it is counted and its row's id
-- returned, for take_back_contact_message() if it cannot be sent; past them, null, and nothing
-- counted.
create function public.count_contact_message(
  p_email text,
  p_ip_hash bytea default null,
  p_user_id uuid default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_address bytea := extensions.digest(lower(trim(p_email)), 'sha256');
  v_ip bytea := p_ip_hash;
  v_id bigint;
begin
  perform pg_advisory_xact_lock(
    hashtextextended('contact_message_sends address ' || encode(v_address, 'hex'), 0)
  );
  if v_ip is not null then
    perform pg_advisory_xact_lock(
      hashtextextended('contact_message_sends ip ' || encode(v_ip, 'hex'), 0)
    );
  end if;
  if p_user_id is not null then
    perform pg_advisory_xact_lock(
      hashtextextended('contact_message_sends user ' || p_user_id::text, 0)
    );
  end if;

  if (
    select count(*) from public.contact_message_sends
    where address_hash = v_address and sent_at > now() - interval '24 hours'
  ) >= 5 or (
    v_ip is not null and (
      (select count(*) from public.contact_message_sends
       where ip_hash = v_ip and sent_at > now() - interval '1 hour') >= 5
      or (select count(*) from public.contact_message_sends
          where ip_hash = v_ip and sent_at > now() - interval '24 hours') >= 20
    )
  ) or (
    p_user_id is not null and (
      select count(*) from public.contact_message_sends
      where user_id = p_user_id and sent_at > now() - interval '24 hours'
    ) >= 5
  ) then
    return null;
  end if;

  insert into public.contact_message_sends (address_hash, ip_hash, user_id)
  values (v_address, v_ip, p_user_id)
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.count_contact_message(text, bytea, uuid)
  from public, anon, authenticated;
grant execute on function public.count_contact_message(text, bytea, uuid) to service_role;

-- Takes back a message counted by count_contact_message() that could not be sent, so that a mail
-- service that is down does not use up the sender's limits.
create function public.take_back_contact_message(p_id bigint)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.contact_message_sends where id = p_id;
$$;

revoke execute on function public.take_back_contact_message(bigint)
  from public, anon, authenticated;
grant execute on function public.take_back_contact_message(bigint) to service_role;

create function public.remove_old_contact_message_sends()
returns void
language sql
set search_path = ''
as $$
  delete from public.contact_message_sends where sent_at < now() - interval '2 days';
$$;

revoke execute on function public.remove_old_contact_message_sends()
  from public, anon, authenticated, service_role;

select cron.schedule(
  'remove-old-contact-message-sends',
  '25 3 * * *',
  'select public.remove_old_contact_message_sends()'
);

-- As before (20261128160000), with the counts of messages to support: hashes kept two days for a
-- limit, which say nothing of the user's own data.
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
    ('auth_email_sends'), ('contact_message_sends');
$$;

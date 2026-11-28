-- The auth emails the Send Email Hook sends (ADR 0179), counted so that one account, and one
-- recipient address, get at most five a day: the codes to confirm an address, to change it, and to
-- reset a password, sent again included. Auth's own limits count all users together, or only the
-- wait between two emails; a guest adding an address needs no captcha (ADR 0171). Addresses are
-- kept as hashes, as the counts need nothing more, and the rows go after two days.

-- The user is not a foreign key: Auth sends a sign-up's code before the new user is written, in the
-- same transaction, so the row would not be found yet. The rows go after two days anyway.
create table public.auth_email_sends (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  address_hash bytea not null,
  sent_at timestamptz not null default now()
);

create index on public.auth_email_sends (user_id, sent_at);
create index on public.auth_email_sends (address_hash, sent_at);

-- Only the hook, with the service role, reads and writes it, through count_auth_emails().
alter table public.auth_email_sends enable row level security;
revoke all on public.auth_email_sends from anon, authenticated;

-- Counts the emails one request of Auth sends: to `p_addresses`, for `p_user_id`. True, and
-- counted, when the account and every address stay within five in the last 24 hours with them;
-- false, and nothing counted, otherwise. A secure email change sends two, one to each address.
create function public.count_auth_emails(p_user_id uuid, p_addresses text[])
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hashes bytea[] := array(
    select extensions.digest(lower(trim(address)), 'sha256') from unnest(p_addresses) as address
  );
  v_hash bytea;
begin
  -- One request at a time per account, so that two at once cannot both pass the count.
  perform pg_advisory_xact_lock(3, hashtext(p_user_id::text));
  foreach v_hash in array v_hashes loop
    perform pg_advisory_xact_lock(4, hashtext(encode(v_hash, 'hex')));
  end loop;

  if (
    select count(*) from public.auth_email_sends
    where user_id = p_user_id and sent_at > now() - interval '24 hours'
  ) + cardinality(v_hashes) > 5 then
    return false;
  end if;
  if exists (
    select 1 from unnest(v_hashes) as wanted (hash)
    where (
      select count(*) from public.auth_email_sends
      where address_hash = wanted.hash and sent_at > now() - interval '24 hours'
    ) >= 5
  ) then
    return false;
  end if;

  insert into public.auth_email_sends (user_id, address_hash)
  select p_user_id, hash from unnest(v_hashes) as hash;
  return true;
end;
$$;

revoke execute on function public.count_auth_emails(uuid, text[])
  from public, anon, authenticated;
grant execute on function public.count_auth_emails(uuid, text[]) to service_role;

-- The counts need a day; a day more covers a clock or a run that is late.
create function public.remove_old_auth_email_sends()
returns void
language sql
set search_path = ''
as $$
  delete from public.auth_email_sends where sent_at < now() - interval '2 days';
$$;

revoke execute on function public.remove_old_auth_email_sends()
  from public, anon, authenticated, service_role;

select cron.schedule(
  'remove-old-auth-email-sends',
  '20 3 * * *',
  'select public.remove_old_auth_email_sends()'
);

-- As before (20261124160000), with the counts of auth emails: hashes kept two days for a limit,
-- which say nothing of the user's own data.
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
    ('auth_email_sends');
$$;

-- Body fat and waist taken from Apple Health or Health Connect (#918, ADR 0224), as the weight is
-- (#22, ADR 0100): a measurement says whether it came from the store, and from which app or scale;
-- one entered in Benchbite wins on its day.

alter table public.body_measurements
  -- Whether the store gave this value, which a later read may then replace.
  add column from_health boolean not null default false,
  -- The app or scale that measured it, when the store named one.
  add column source text check (length(source) between 1 and 80),
  add check (from_health or source is null),
  -- The store has only these two.
  add check (not from_health or kind in ('body_fat', 'waist'));

-- Any other write is the user's, wherever it comes from: the app, which writes the rows directly,
-- also in builds older than this (ADR 0157), Bite's cards and an assistant. It makes the day the
-- user's own, so the store no longer changes it. Only import_body_measurements() keeps a value as
-- the store's, which it says for its own writes alone.
create function public.mark_own_body_measurement()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('benchbite.importing_health', true), '') <> 'on' then
    new.from_health := false;
    new.source := null;
  end if;
  return new;
end;
$$;

revoke execute on function public.mark_own_body_measurement() from public, anon, authenticated;

create trigger body_measurements_mark_own
  before insert or update on public.body_measurements
  for each row execute function public.mark_own_body_measurement();

-- Keeps the body fat and waist read from the store, the latest of each day as the app found it:
-- [{day, kind, value, source}], body fat in percent and waist in centimetres. A day the user
-- logged a value of that kind keeps it. Days outside the last 60, values outside the table's ranges
-- and anything else malformed are left out. Returns how many values changed.
create function public.import_body_measurements(measurements jsonb, today date)
returns integer
language plpgsql
-- Says its writes are the store's, which the trigger above lets through only for it.
security definer
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  changed integer;
begin
  if caller_id is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  perform public.assert_device_today(import_body_measurements.today);
  if import_body_measurements.measurements is null
    or jsonb_typeof(import_body_measurements.measurements) <> 'array'
    or jsonb_array_length(import_body_measurements.measurements) > 120 then
    raise exception 'Measurements are a list of at most 120' using errcode = '22023';
  end if;

  perform set_config('benchbite.importing_health', 'on', true);

  -- Materialized, so that its filter runs before any cast below, as in import_weights().
  with given as materialized (
    select m, place
    from jsonb_array_elements(import_body_measurements.measurements) with ordinality as e(m, place)
    where jsonb_typeof(m -> 'value') = 'number'
      and m ->> 'kind' in ('body_fat', 'waist')
      and m ->> 'day' ~ '^\d{4}-\d{2}-\d{2}$'
      and pg_input_is_valid(m ->> 'day', 'date')
  ), read as (
    select distinct on (day, kind) day, kind, value, source
    from (
      select
        (m ->> 'day')::date as day,
        (m ->> 'kind')::public.body_measurement as kind,
        round((m ->> 'value')::numeric, 1) as value,
        public.health_source_name(
          case when jsonb_typeof(m -> 'source') = 'string' then m ->> 'source' end
        ) as source,
        place
      from given
    ) r
    where day between import_body_measurements.today - 59 and import_body_measurements.today
      and case kind
        when 'body_fat' then value between 2 and 75
        else value between 10 and 250
      end
    order by day, kind, place desc
  ), kept as (
    insert into public.body_measurements as b (user_id, kind, measured_on, value, from_health, source)
    select caller_id, r.kind, r.day, r.value, true, r.source
    from read r
    on conflict on constraint body_measurements_pkey do update
      set value = excluded.value, source = excluded.source
      where b.from_health
        and (b.value, b.source) is distinct from (excluded.value, excluded.source)
    returning 1
  )
  select count(*) into changed from kept;

  perform set_config('benchbite.importing_health', '', true);
  return changed;
end;
$$;

revoke execute on function public.import_body_measurements(jsonb, date) from public, anon;
grant execute on function public.import_body_measurements(jsonb, date) to authenticated;

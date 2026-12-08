-- A connected assistant reads a workout's heart rate zones as Bite and the app do (#874, ADR 0209,
-- ADR 0211), by the highest heart rate, but only one a workout measured: an estimate is
-- 208 - 0.7 × age, which would give away the age the assistant may not read (ADR 0208), so the
-- assistant gets none until a workout measured it (decided on 2026-12-08). The function reads the
-- caller's own rows itself, as the assistant may not read the profile; as before (20261208230000)
-- otherwise. It reads only; neither the assistant nor Bite changes a workout's heart rate.
create or replace function public.max_heart_rate()
returns table (bpm integer, measured boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with estimate as (
    select round(208 - 0.7 * public.age_in_years(p.birth_year))::integer as bpm
    from public.profiles p
    where p.user_id = (select auth.uid())
  ),
  highest as (
    select max(l.heart_rate_max)::integer as bpm
    from public.workout_logs l
    where l.user_id = (select auth.uid())
  )
  select
    greatest(e.bpm, h.bpm),
    coalesce(h.bpm > e.bpm, false)
  from estimate e
  cross join highest h
  -- An assistant gets a measured one only.
  where coalesce((select auth.jwt() ->> 'role'), '') <> 'assistant' or h.bpm > e.bpm;
$$;

grant execute on function public.max_heart_rate() to assistant;

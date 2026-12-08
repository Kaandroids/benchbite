-- The highest heart rate a user's heart rate zones are counted from (#835, ADR 0209): estimated from
-- the age by Tanaka et al. (2001), 208 - 0.7 x age, or the highest any of their workouts measured
-- once one went above that, as no estimate fits every heart. Kept here rather than in the app so
-- that the connector can give the same zones (ADR 0205), and so that the rule can change without a
-- new build (ADR 0157). Read through row level security, as the user who calls it.
create function public.max_heart_rate()
returns table (bpm integer, measured boolean)
language sql
stable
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
  cross join highest h;
$$;

revoke execute on function public.max_heart_rate() from public, anon;
grant execute on function public.max_heart_rate() to authenticated;

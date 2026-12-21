-- The user's own calories may no longer be set under their calorie floor (#946, ADR 0232). Bite's
-- proposals and the assistants were held to it already (check_coach_targets(), ADR 0053); the app
-- only warned. A trigger holds every way in to the table: save_own_nutrition_targets(), which the
-- app, Bite's proposals and the assistants call, and the column grants older builds kept.
--
-- Older builds that still send calories between 800 and the floor get the error BB037, which they
-- show as the goals' save error, as they show any error of the call (ADR 0157).
--
-- Own targets already under the floor are kept as they are: the trigger looks only at calories
-- being written, so leaving them out of use, removing them or changing the profile still works.

-- A user's floor, the midpoint without a sex, in one place for the trigger below and
-- check_coach_targets(). As the caller, so that a client asking of another user, whose profile it
-- cannot read, only learns the midpoint.
create or replace function public.calorie_floor_of(user_id uuid)
returns integer
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (select public.calorie_floor(p) from public.profiles p where p.user_id = calorie_floor_of.user_id),
    public.calorie_floor(null::public.sex)
  );
$$;

revoke all on function public.calorie_floor_of(uuid) from public, anon, authenticated;

-- As before (20261030230000_coach_proposals.sql), with the floor from calorie_floor_of().
create or replace function public.check_coach_targets(change jsonb)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if (change ->> 'calories')::integer < public.calorie_floor_of((select auth.uid())) then
    raise exception 'Targets below the calorie floor' using errcode = 'BB037';
  end if;
end;
$$;

-- Refuses calories under the floor of the row's user.
create or replace function public.refuse_own_calories_under_floor()
returns trigger
language plpgsql
-- Reads the user's sex whoever writes: the row's user is always the caller (by its policies), but
-- the profile is read here without relying on the caller's role or policies.
security definer
set search_path = ''
as $$
begin
  if new.calories < public.calorie_floor_of(new.user_id) then
    raise exception 'Targets below the calorie floor' using errcode = 'BB037';
  end if;
  return new;
end;
$$;

revoke all on function public.refuse_own_calories_under_floor() from public, anon, authenticated;

-- On an update only when the calories are written, so that taking own targets out of use keeps
-- ones set before this change.
create or replace trigger own_nutrition_targets_at_the_floor
  before insert or update of calories on public.own_nutrition_targets
  for each row execute function public.refuse_own_calories_under_floor();

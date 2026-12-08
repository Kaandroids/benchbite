-- What a connected assistant may change of the user's training and targets (#848, ADR 0210):
-- create a workout, change one's name, weekdays, exercises, sets and targets, archive one, and set
-- the calorie and macro targets; not delete a workout, nor run one, which stay the app's.

-- A workout changed in place: what a change names, the rest as it is. The exercises a workout has
-- keep what the change does not name, their rest and their sets' own targets too, which a whole
-- workout sent from outside would lose. Swaps, removals and additions are Bite's
-- (edited_workout_exercises(), ADR 0058); `adjust` sets the sets or target of an exercise the
-- workout keeps. Saved by save_workout(), with its checks, limits and the days kept before today
-- (ADR 0041).
create function public.change_workout(workout_id bigint, change jsonb, today date)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  workout jsonb;
  adjust jsonb := coalesce(change -> 'adjust', '[]');
  present text[];
begin
  if (select auth.uid()) is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if change is null or jsonb_typeof(change) <> 'object' or jsonb_typeof(adjust) <> 'array' then
    raise exception 'A change is an object, its adjustments a list' using errcode = '22023';
  end if;
  -- The caller's own, locked as a proposal's is, or BB006.
  workout := public.workout_to_propose(change_workout.workout_id);

  present := array(select e ->> 'exerciseId' from jsonb_array_elements(workout -> 'exercises') e);
  -- An exercise is changed once, as edited_workout_exercises() asks of swaps and removals: adjusted
  -- once, and not swapped or removed as well.
  if (select count(*) <> count(distinct a ->> 'exerciseId') from jsonb_array_elements(adjust) a)
    or exists (
      select 1 from jsonb_array_elements(adjust) a
      where a ->> 'exerciseId' in (
        select s ->> 'replace' from jsonb_array_elements(coalesce(change -> 'swaps', '[]')) s
        union all
        select r from jsonb_array_elements_text(coalesce(change -> 'remove', '[]')) r
      )
    ) then
    raise exception 'Changes overlap' using errcode = 'BB040';
  end if;
  if exists (
    select 1 from jsonb_array_elements(adjust) a
    where not (a ->> 'exerciseId' = any (present))
  ) then
    raise exception 'An exercise to adjust is not in the workout' using errcode = 'BB039';
  end if;
  -- A new number of sets drops the sets' own targets, which were for the old number.
  workout := jsonb_set(workout, '{exercises}', coalesce((
    select jsonb_agg(
      case when a.value is null then e.value
        else (case when a.value ? 'sets' then e.value - 'setTargets' else e.value end)
          || jsonb_strip_nulls(jsonb_build_object(
            'sets', a.value -> 'sets',
            'target', a.value -> 'target'
          ))
      end
      order by e.ordinality
    )
    from jsonb_array_elements(workout -> 'exercises') with ordinality e
    left join lateral (
      select x.value from jsonb_array_elements(adjust) x
      where x.value ->> 'exerciseId' = e.value ->> 'exerciseId'
    ) a on true
  ), '[]'));

  if jsonb_array_length(coalesce(change -> 'swaps', '[]'))
    + jsonb_array_length(coalesce(change -> 'remove', '[]'))
    + jsonb_array_length(coalesce(change -> 'add', '[]')) > 0 then
    workout := jsonb_set(
      workout, '{exercises}', public.edited_workout_exercises(workout, change)
    );
  end if;
  if change ? 'name' then
    workout := jsonb_set(workout, '{name}', change -> 'name');
  end if;
  if change ? 'weekdays' then
    workout := jsonb_set(workout, '{weekdays}', change -> 'weekdays');
  end if;
  return public.save_workout(workout, change_workout.today);
end;
$$;

-- The connector's only: the app edits a whole workout in its editor (save_workout()).
revoke execute on function public.change_workout(bigint, jsonb, date) from public, anon, authenticated;
grant execute on function public.change_workout(bigint, jsonb, date) to assistant;

-- A new workout, archiving one, and the user's own targets, as the app saves them.
grant execute on function public.save_workout(jsonb, date) to assistant;
grant execute on function public.set_workout_active(bigint, boolean, date) to assistant;
grant execute on function public.save_own_nutrition_targets(jsonb, date) to assistant;

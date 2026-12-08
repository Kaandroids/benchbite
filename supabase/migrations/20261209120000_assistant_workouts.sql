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
  -- What `adjust` names, as the app's editor changes it (src/workouts/set-targets.ts): a new
  -- number of sets keeps the sets' own targets for as many sets, a set added taking the last one's
  -- (ADR 0138), unless the change gives them itself; a new target range leaves them, as they are
  -- the user's own and come first.
  workout := jsonb_set(workout, '{exercises}', coalesce((
    select jsonb_agg(
      case when a.value is null then e.value
        else e.value || jsonb_strip_nulls(jsonb_build_object(
          'sets', a.value -> 'sets',
          'target', a.value -> 'target',
          'restSeconds', a.value -> 'restSeconds',
          'setTargets', case
            when a.value ? 'setTargets' then a.value -> 'setTargets'
            when a.value ? 'sets' and jsonb_typeof(e.value -> 'setTargets') = 'array'
              and jsonb_array_length(e.value -> 'setTargets') > 0 then (
                select jsonb_agg(
                  e.value -> 'setTargets' -> least(n - 1, jsonb_array_length(e.value -> 'setTargets') - 1)
                  order by n
                )
                from generate_series(1, (a.value ->> 'sets')::integer) n
              )
          end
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
    -- An exercise swapped in or added takes the rest the change gives it; without one, none for a
    -- distance out of a superset, as the app's editor gives it, else the rest it has.
    workout := jsonb_set(workout, '{exercises}', (
      select jsonb_agg(
        case
          when incoming.rest is not null then e.value || jsonb_build_object('restSeconds', incoming.rest)
          when incoming.id is not null and public.target_kind(x) = 'distance'
            and jsonb_typeof(e.value -> 'superset') is distinct from 'number'
            then e.value || '{"restSeconds": 0}'
          else e.value
        end
        order by e.ordinality
      )
      from jsonb_array_elements(workout -> 'exercises') with ordinality e
      left join lateral (
        select items.id, nullif(items.rest, 'null') as rest
        from (
          select s ->> 'with' as id, s -> 'restSeconds' as rest
          from jsonb_array_elements(coalesce(change -> 'swaps', '[]')) s
          union all
          select a ->> 'exerciseId', a -> 'restSeconds'
          from jsonb_array_elements(coalesce(change -> 'add', '[]')) a
        ) items
        where items.id = e.value ->> 'exerciseId'
      ) incoming on true
      left join public.exercises x on x.id = e.value ->> 'exerciseId'
    ));
  end if;
  -- The exercises of a superset share one rest (check_supersets()): one the change gives an
  -- exercise of it goes to all of them, as the app's editor does (src/workouts/supersets.ts). Two
  -- different ones for the same superset are left to that check to refuse.
  workout := jsonb_set(workout, '{exercises}', coalesce((
    select jsonb_agg(
      case when shared.rests = 1 then e.value || jsonb_build_object('restSeconds', shared.rest)
        else e.value end
      order by e.ordinality
    )
    from jsonb_array_elements(workout -> 'exercises') with ordinality e
    left join lateral (
      select count(distinct (m.value ->> 'restSeconds')::integer) as rests, min((m.value ->> 'restSeconds')::integer) as rest
      from jsonb_array_elements(workout -> 'exercises') m
      where jsonb_typeof(e.value -> 'superset') = 'number'
        and m.value -> 'superset' = e.value -> 'superset'
        and m.value ->> 'exerciseId' in (
          select a ->> 'exerciseId' from jsonb_array_elements(adjust) a where a ? 'restSeconds'
          union all
          select s ->> 'with' from jsonb_array_elements(coalesce(change -> 'swaps', '[]')) s
          where jsonb_typeof(s -> 'restSeconds') = 'number'
        )
    ) shared on true
  ), '[]'));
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

-- A new workout and archiving one, as the app saves them.
grant execute on function public.save_workout(jsonb, date) to assistant;
grant execute on function public.set_workout_active(bigint, boolean, date) to assistant;

-- The user's own targets, set by an assistant within the calorie floor, as Bite's proposals are
-- (ADR 0053): the app lets the user go under it, with a warning, which an assistant would not show.
create function public.save_own_targets_within_floor(targets jsonb, today date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  perform public.check_coach_targets(targets);
  perform public.save_own_nutrition_targets(targets || '{"inUse": true}', today);
end;
$$;

revoke execute on function public.save_own_targets_within_floor(jsonb, date)
  from public, anon, authenticated;
grant execute on function public.save_own_targets_within_floor(jsonb, date) to assistant;

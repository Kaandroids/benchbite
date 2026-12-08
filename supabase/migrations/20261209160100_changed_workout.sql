-- A workout as a change leaves it (ADR 0211), for the connector's change_workout() and Bite's
-- proposals alike, so that both change a workout by the same rules: its name and weekdays, the
-- sets, target, rest and sets' own targets of an exercise it keeps (`adjust`), and exercises
-- swapped, removed or added (edited_workout_exercises()). It saves nothing: save_workout() does,
-- with its checks.

create function public.changed_workout(workout jsonb, change jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  adjust jsonb := coalesce(change -> 'adjust', '[]');
  present text[];
begin
  if change is null or jsonb_typeof(change) <> 'object' or jsonb_typeof(adjust) <> 'array' then
    raise exception 'A change is an object, its adjustments a list' using errcode = '22023';
  end if;
  if not (
    change ? 'name' or change ? 'weekdays'
    or jsonb_array_length(adjust) + jsonb_array_length(coalesce(change -> 'swaps', '[]'))
      + jsonb_array_length(coalesce(change -> 'remove', '[]'))
      + jsonb_array_length(coalesce(change -> 'add', '[]')) > 0
  ) then
    raise exception 'A change changes something' using errcode = '22023';
  end if;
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
    -- An exercise swapped in or added takes the rest the change gives it, else the one
    -- edited_workout_exercises() gives it.
    workout := jsonb_set(workout, '{exercises}', coalesce((
      select jsonb_agg(
        case when incoming.rest is not null
          then e.value || jsonb_build_object('restSeconds', incoming.rest)
          else e.value
        end
        order by e.ordinality
      )
      from jsonb_array_elements(workout -> 'exercises') with ordinality e
      left join lateral (
        select nullif(items.rest, 'null') as rest
        from (
          select s ->> 'with' as id, s -> 'restSeconds' as rest
          from jsonb_array_elements(coalesce(change -> 'swaps', '[]')) s
          union all
          select a ->> 'exerciseId', a -> 'restSeconds'
          from jsonb_array_elements(coalesce(change -> 'add', '[]')) a
        ) items
        where items.id = e.value ->> 'exerciseId'
      ) incoming on true
    ), '[]'));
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
  return workout;
end;
$$;

revoke execute on function public.changed_workout(jsonb, jsonb) from public, anon, authenticated;

-- As before (20261209130000), through changed_workout().
create or replace function public.change_workout(workout_id bigint, change jsonb, today date)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  -- The caller's own, locked as a proposal's is, or BB006.
  return public.save_workout(
    public.changed_workout(public.workout_to_propose(change_workout.workout_id), change),
    change_workout.today
  );
end;
$$;

-- Bite proposes all that change_workout() changes (ADR 0211): each edit is a change as it takes
-- one, with the workout's id. As before (20261102140100) otherwise.
create or replace function public.propose_coach_workouts(thread_id bigint, edits jsonb, today date)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  workouts jsonb := '[]';
  edit jsonb;
begin
  if edits is null or jsonb_typeof(edits) <> 'array'
    or jsonb_array_length(edits) not between 1 and 3 then
    raise exception 'Edits are a list of 1 to 3' using errcode = '22023';
  end if;
  for edit in select e from jsonb_array_elements(edits) e loop
    workouts := workouts || jsonb_build_array(public.changed_workout(
      public.workout_to_propose((edit ->> 'workoutId')::bigint), edit - 'workoutId'
    ));
  end loop;
  return public.propose_coach_change(
    propose_coach_workouts.thread_id,
    'workouts',
    jsonb_build_object('workouts', workouts),
    propose_coach_workouts.today
  );
end;
$$;

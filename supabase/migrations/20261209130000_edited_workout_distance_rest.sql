-- Bite's proposals give an exercise added or swapped in the rest the app's editor gives one, by
-- its exercise's kind (src/workouts/draft.ts): none for a distance, as a run or a row needs none
-- between sets; 90 seconds for another added, or put in a distance's place; else, as before, the
-- rest of the one it replaces. In a superset it keeps the superset's (check_supersets()). The
-- function now reads the library, so it is stable, no longer immutable.
--
-- The connector's change_workout() (ADR 0210) had the rule for a distance itself; it now takes
-- edited_workout_exercises()'s, and only puts in a rest the change gives.

create or replace function public.edited_workout_exercises(workout jsonb, edit jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  swaps jsonb := coalesce(edit -> 'swaps', '[]');
  removals jsonb := coalesce(edit -> 'remove', '[]');
  removed text[];
  added jsonb := coalesce(edit -> 'add', '[]');
  present text[];
  replaced text[];
  touched text[];
  incoming text[];
  result jsonb;
begin
  if jsonb_typeof(swaps) <> 'array' or jsonb_typeof(added) <> 'array'
    or jsonb_typeof(removals) <> 'array' then
    raise exception 'Swaps, removals and additions are lists' using errcode = '22023';
  end if;
  if exists (
      select 1 from jsonb_array_elements(swaps) s
      where jsonb_typeof(s -> 'replace') is distinct from 'string'
        or jsonb_typeof(s -> 'with') is distinct from 'string'
    )
    or exists (
      select 1 from jsonb_array_elements(removals) r
      where jsonb_typeof(r) <> 'string'
    )
    or exists (
      select 1 from jsonb_array_elements(added) a
      where jsonb_typeof(a -> 'exerciseId') is distinct from 'string'
    ) then
    raise exception 'An edit names each exercise it changes' using errcode = '22023';
  end if;
  removed := array(select jsonb_array_elements_text(removals));
  if jsonb_array_length(swaps) + cardinality(removed) + jsonb_array_length(added) = 0 then
    raise exception 'An edit changes something' using errcode = '22023';
  end if;

  present := array(select e ->> 'exerciseId' from jsonb_array_elements(workout -> 'exercises') e);
  replaced := array(select s ->> 'replace' from jsonb_array_elements(swaps) s);
  touched := replaced || removed;
  incoming := array(select s ->> 'with' from jsonb_array_elements(swaps) s)
    || array(select a ->> 'exerciseId' from jsonb_array_elements(added) a);
  if not touched <@ present then
    raise exception 'An exercise to replace or remove is not in the workout' using errcode = 'BB039';
  end if;
  if cardinality(touched) <> (select count(distinct t) from unnest(touched) t)
    or cardinality(incoming) <> (select count(distinct i) from unnest(incoming) i)
    or exists (
      select 1 from unnest(present) p where p = any (touched) group by p having count(*) > 1
    )
    -- What comes in is not in the workout as it stays, nor one taken out.
    or exists (select 1 from unnest(incoming) i where i = any (present)) then
    raise exception 'Changes overlap' using errcode = 'BB040';
  end if;

  result := coalesce((
    -- The workout's own first, in their order, then the added ones in theirs.
    select jsonb_agg(item order by part, position)
    from (
      select
        case when swap.value is null then e.value
          -- One swapped in has none of the other's own set targets.
          else (e.value - 'setTargets') || jsonb_build_object(
            'exerciseId', swap.value ->> 'with',
            'sets', swap.value -> 'sets',
            'target', swap.value -> 'target',
            'replaced', e.value ->> 'exerciseId'
          )
        end as item,
        0 as part,
        e.ordinality as position
      from jsonb_array_elements(workout -> 'exercises') with ordinality e
      left join lateral (
        select s.value from jsonb_array_elements(swaps) s
        where s.value ->> 'replace' = e.value ->> 'exerciseId'
      ) swap on true
      where not (e.value ->> 'exerciseId' = any (removed))
      union all
      select
        jsonb_build_object(
          'exerciseId', a.value ->> 'exerciseId',
          'sets', a.value -> 'sets',
          'restSeconds', 90,
          'added', true,
          'target', a.value -> 'target'
        ),
        1,
        a.ordinality
      from jsonb_array_elements(added) with ordinality a
    ) items
  ), '[]'::jsonb);

  -- An exercise swapped keeps its place in its superset, and one added joins none. A superset left
  -- with one exercise by a removal is split up, as one exercise is no superset.
  -- Out of a superset, one put in rests as the app's editor gives it (src/workouts/draft.ts), by
  -- its exercise's kind: none for a distance; else 90 seconds when added or in a distance's place,
  -- or the rest of the one it replaces. In a superset it keeps the superset's (check_supersets()).
  return coalesce((
    select jsonb_agg(
      case
        when jsonb_typeof(b.item -> 'superset') is distinct from 'number'
          and (i.value ? 'added' or i.value ? 'replaced') then
          b.item || jsonb_build_object('restSeconds', case
            when public.metric_target_kind(x_in.metrics) = 'distance' then 0
            when i.value ? 'added'
              or public.metric_target_kind(x_out.metrics) = 'distance' then 90
            else (b.item ->> 'restSeconds')::integer
          end)
        else b.item
      end
      order by i.ordinality
    )
    from (
      select e.value, e.ordinality,
        count(*) over (partition by e.value -> 'superset') as members
      from jsonb_array_elements(result) with ordinality e
    ) i
    cross join lateral (
      select (case when i.members < 2 then i.value - 'superset' else i.value end)
        - 'added' - 'replaced' as item
    ) b
    left join public.exercises x_in on x_in.id = i.value ->> 'exerciseId'
    left join public.exercises x_out on x_out.id = i.value ->> 'replaced'
  ), '[]'::jsonb);
end;
$$;

create or replace function public.change_workout(workout_id bigint, change jsonb, today date)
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
    -- An exercise swapped in or added takes the rest the change gives it, else the one
    -- edited_workout_exercises() gives it.
    workout := jsonb_set(workout, '{exercises}', (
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

-- Bite's proposals give an exercise added or swapped in the rest the app's editor gives one: none
-- for a distance, as a run or a row needs none between sets, else 90 seconds as before; one swapped
-- into a superset keeps the superset's rest. The connector's change_workout() gives the same.

create or replace function public.edited_workout_exercises(workout jsonb, edit jsonb)
returns jsonb
language plpgsql
immutable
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
            'target', swap.value -> 'target'
          )
          -- A distance swapped in out of a superset has no rest, as the app's editor gives one;
          -- in a superset it keeps the superset's.
          || case
            when swap.value -> 'target' ? 'meters'
              and jsonb_typeof(e.value -> 'superset') is distinct from 'number'
              then '{"restSeconds": 0}'::jsonb
            else '{}'::jsonb
          end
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
          -- As the app's editor gives it (src/workouts/draft.ts): none for a distance, its target
          -- in meters as save_workout() holds it to the exercise, else 90 seconds.
          'restSeconds', case when a.value -> 'target' ? 'meters' then 0 else 90 end,
          'target', a.value -> 'target'
        ),
        1,
        a.ordinality
      from jsonb_array_elements(added) with ordinality a
    ) items
  ), '[]'::jsonb);

  -- An exercise swapped keeps its place in its superset, and one added joins none. A superset left
  -- with one exercise by a removal is split up, as one exercise is no superset.
  return coalesce((
    select jsonb_agg(
      case when i.members < 2 then i.value - 'superset' else i.value end
      order by i.ordinality
    )
    from (
      select e.value, e.ordinality,
        count(*) over (partition by e.value -> 'superset') as members
      from jsonb_array_elements(result) with ordinality e
    ) i
  ), '[]'::jsonb);
end;
$$;

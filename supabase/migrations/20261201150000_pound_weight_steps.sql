-- Weights go up or down by the steps of the user's unit (#794, ADR 0188): a user of pounds by 5 lb
-- for every kind of equipment, a user of kilograms as before. Kilograms stay what is stored, so a
-- step in pounds is its weight in kilograms.

-- The weight a target goes up or down by, in kilograms, for the equipment and the user's unit
-- (weightStepOf() in src/sets/fields.ts). weight_step(equipment) stays, for kilograms.
create function public.weight_step(equipment public.equipment, unit public.weight_unit)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case
    when unit = 'lb' then 2.26796185
    else public.weight_step(equipment)
  end;
$$;

revoke execute on function public.weight_step(public.equipment, public.weight_unit) from public, anon;
grant execute on function public.weight_step(public.equipment, public.weight_unit) to authenticated;

-- As in 20261117090000_set_targets_exercise.sql, with the steps of the caller's unit.
create or replace function public.set_targets(workout_id bigint)
returns table (
  exercise_position smallint,
  exercise_id text,
  set_position smallint,
  weight_kg numeric,
  reps integer,
  seconds integer,
  own boolean
)
language plpgsql
stable
set search_path = ''
as $$
declare
  -- The caller's unit, whose steps a weight goes up or down by (ADR 0188).
  unit public.weight_unit := coalesce(
    (select p.weight_unit from public.profiles p where p.user_id = (select auth.uid())), 'kg'
  );
  exercise record;
  logs bigint[];
  i integer;
  target jsonb;
  previous public.logged_sets;
  low integer;
  high integer;
  step numeric;
  short integer;
begin
  for exercise in
    select e.position, e.exercise_id, e.sets, e.target_reps_min, e.target_reps_max,
      e.target_seconds, e.set_targets, x.metrics, x.equipment
    from public.workout_exercises e
    join public.exercises x on x.id = e.exercise_id
    where e.workout_id = set_targets.workout_id
    order by e.position
  loop
    exercise_position := exercise.position;
    exercise_id := exercise.exercise_id;
    if exercise.set_targets is not null then
      for i in 0 .. exercise.sets - 1 loop
        target := coalesce(exercise.set_targets -> i, exercise.set_targets -> -1);
        set_position := i;
        weight_kg := (target ->> 'weightKg')::numeric;
        reps := (target ->> 'reps')::integer;
        seconds := (target ->> 'seconds')::integer;
        own := true;
        return next;
      end loop;
      continue;
    end if;

    continue when 'distance' = any (exercise.metrics);
    -- The exercise's latest three logs, newest first, as last_sets() finds the latest.
    logs := array(
      select l.id
      from public.workout_logs l
      where exists (
        select 1 from public.logged_sets t
        where t.log_id = l.id and t.exercise_id = exercise.exercise_id
      )
      order by l.finished_at desc, l.id desc
      limit 3
    );
    continue when cardinality(logs) = 0;
    step := public.weight_step(exercise.equipment, unit);

    for i in 0 .. exercise.sets - 1 loop
      previous := public.logged_set_at(logs[1], exercise.exercise_id, i);
      set_position := i;
      own := false;
      weight_kg := previous.weight_kg;
      reps := null;
      seconds := null;
      if 'reps' = any (exercise.metrics) then
        low := coalesce(exercise.target_reps_min, previous.reps);
        high := coalesce(exercise.target_reps_max, low);
        select count(*) into short
        from unnest(logs) l
        where (public.logged_set_at(l, exercise.exercise_id, i)).reps < low;
        if previous.weight_kg is null then
          reps := least(previous.reps + 1, 999);
        elsif previous.reps >= high then
          weight_kg := least(previous.weight_kg + step, 999.99);
          reps := low;
        elsif short = 3 and previous.weight_kg - step >= step then
          weight_kg := previous.weight_kg - step;
          reps := (low + high + 1) / 2;
        else
          reps := least(previous.reps + 1, high);
        end if;
      else
        seconds := case
          when previous.seconds >= exercise.target_seconds then least(previous.seconds + 5, 86400)
          else coalesce(exercise.target_seconds, previous.seconds)
        end;
      end if;
      continue when reps is null and seconds is null;
      return next;
    end loop;
  end loop;
end;
$$;


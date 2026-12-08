-- Each workout of each day, with what became of it (#847): the connector's get_workout_history,
-- and Bite's, which shares it, name the workouts done, missed, skipped, still due and extra, and
-- the day a moved one was planned for, where day_training() only counts them. Asked for by Claude
-- testing the connector: a user with several workouts a day cannot otherwise tell which moved
-- where. The rules are day_workouts()'s (ADR 0028, ADR 0041), as day_training() counts them.
create function public.training_history(from_day date, to_day date, today date)
returns table(
  day date,
  workout_id bigint,
  name text,
  -- What names a workout without a name, as the app does.
  type public.workout_type,
  -- done, missed, skipped, due (today or later, not done yet) or extra (done on a day it was not due,
  -- or again on a day it was done)
  status text,
  -- The day a moved workout was planned for, when it counts on another.
  planned_for date
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform public.assert_device_today(training_history.today);

  return query
  with bounds as (
    select
      training_history.from_day as first_day,
      -- A year back over a 29 February spans 367 days.
      least(training_history.to_day, training_history.from_day + 366) as last_day
  ),
  -- Only from the day the streak starts, as day_training() counts: before it, the plan was not
  -- the user's yet.
  due as (
    select w.day, w.workout_id, w.name, w.type, w.done, w.skipped, w.counts
    from bounds b
    cross join lateral public.day_workouts(
      greatest(b.first_day, public.streak_start()), b.last_day, training_history.today
    ) w
  ),
  logs as (
    select g.started_on as day, g.source_workout_id as workout_id, g.name, g.type,
      -- A workout logged again on a day: the first log is the one a due workout counts.
      row_number() over (
        partition by g.started_on, g.source_workout_id order by g.started_at
      ) as n
    from bounds b
    join public.workout_logs g
      on g.user_id = (select auth.uid()) and g.started_on between b.first_day and b.last_day
  )
  select
    d.day,
    d.workout_id,
    d.name,
    d.type,
    case
      when d.counts then 'done'
      when d.skipped then 'skipped'
      when d.day < training_history.today then 'missed'
      else 'due'
    end,
    m.from_on
  from due d
  left join public.workout_moves m
    on m.user_id = (select auth.uid()) and m.workout_id = d.workout_id and m.to_on = d.day
  union all
  -- A log that no workout due that day counts: a workout not planned, done on another day than
  -- the one it was due, or done again on a day it was done already.
  select g.day, g.workout_id, g.name, g.type, 'extra', null::date
  from logs g
  where not (
    g.n = 1
    and exists (
      select 1 from due d where d.day = g.day and d.workout_id = g.workout_id and d.counts
    )
  )
  -- By day, status and name: the positions of the columns above, which a new one must keep.
  order by 1, 5, 3;
end;
$$;

revoke execute on function public.training_history(date, date, date) from public, anon;
grant execute on function public.training_history(date, date, date) to authenticated, assistant;

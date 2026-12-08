-- An assistant does not correct a workout done (ADR 0210, after #877), so a workout log keeps no
-- mark of one: its trigger and column go, and edit_workout_log() is again as it was
-- (20261115180000), without touching the log's row for the mark. No app reads the column.

drop trigger mark_assistant_change on public.workout_logs;
alter table public.workout_logs drop column assistant_client_id;

-- As in 20261115180000_supersets.sql.
create or replace function public.edit_workout_log(log_id bigint, log jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  started timestamptz;
  finished timestamptz;
  sends_times boolean := jsonb_path_exists(log, '$.exercises[*].sets[*].doneAt');
  -- An app from before supersets sends none, and its edit keeps them. A newer app sends the key
  -- for every exercise, null for one on its own.
  sends_supersets boolean := jsonb_path_exists(log, '$.exercises[*].superset');
begin
  if caller_id is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;

  select l.started_at, l.finished_at into started, finished
  from public.workout_logs l
  where l.id = edit_workout_log.log_id and l.user_id = caller_id;
  if not found then
    raise exception 'Workout log not found' using errcode = 'BB013';
  end if;

  perform public.check_sets(log);

  -- Without times sent, a set keeps the time of the set at its place, but only in an exercise
  -- whose sets were not added or removed: otherwise the times would move one set over.
  with old as (
    delete from public.logged_sets s
    where s.log_id = edit_workout_log.log_id
    returning s.exercise_position, s.exercise_id, s.set_position, s.done_at, s.superset
  ), old_supersets as (
    select distinct o.exercise_position, o.exercise_id, o.superset
    from old o
  ), new as (
    select n.*, count(*) over (partition by n.exercise_position, n.exercise_id) as sets
    from public.sets_of(log) n
  ), old_counts as (
    select o.exercise_position, o.exercise_id, count(*) as sets
    from old o
    group by o.exercise_position, o.exercise_id
  )
  insert into public.logged_sets (
    log_id, user_id, exercise_position, set_position, exercise_id, weight_kg, reps, seconds, meters,
    done_at, superset
  )
  select edit_workout_log.log_id, caller_id, n.exercise_position, n.set_position, n.exercise_id,
    n.weight_kg, n.reps, n.seconds, n.meters,
    public.done_at_within(
      case
        when sends_times then n.done_at
        when c.sets = n.sets then o.done_at
      end,
      started,
      finished
    ),
    case
      when sends_supersets then public.superset_of(log, n.exercise_position)
      else u.superset
    end
  from new n
  left join old_counts c using (exercise_position, exercise_id)
  left join old o using (exercise_position, exercise_id, set_position)
  left join old_supersets u using (exercise_position, exercise_id);
end;
$$;

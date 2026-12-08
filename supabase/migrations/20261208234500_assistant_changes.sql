-- Which assistant last added or changed a row (#848, ADR 0210): the connector may change the
-- user's meals, weight, workouts, targets and past workouts, and the app will show what an
-- assistant did (#849). Each row keeps the client_id of the assistant's token, which only Auth's
-- OAuth server gives (ADR 0207); a change from the app to what the row says clears it, as the row
-- is then no longer as the assistant left it.

create function public.mark_assistant_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.assistant_client_id := nullif(auth.jwt() ->> 'client_id', '')::uuid;
  return new;
end;
$$;

alter table public.meal_entries add column assistant_client_id uuid;
alter table public.weight_entries add column assistant_client_id uuid;
alter table public.workouts add column assistant_client_id uuid;
alter table public.workout_logs add column assistant_client_id uuid;
alter table public.own_nutrition_targets add column assistant_client_id uuid;

comment on column public.meal_entries.assistant_client_id is
  'The assistant that last added or changed the row, by its OAuth client; null for the app.';
comment on column public.weight_entries.assistant_client_id is
  'The assistant that last added or changed the row, by its OAuth client; null for the app.';
comment on column public.workouts.assistant_client_id is
  'The assistant that last added or changed the workout, by its OAuth client; null for the app.';
comment on column public.workout_logs.assistant_client_id is
  'The assistant that last corrected the log, by its OAuth client; null for the app.';
comment on column public.own_nutrition_targets.assistant_client_id is
  'The assistant that last set the targets, by its OAuth client; null for the app.';

-- Only a change to what the row says moves the mark: the database's own updates, as a workout
-- held while premium has ended, the health data on a log or the targets no longer in use, leave
-- it as it was. assistant_client_id itself is listed, so that a function changing a row through
-- another table can touch it (edit_workout_log() below).
create trigger mark_assistant_change
  before insert or update of day, meal, food_id, custom_food_id, recipe_id, grams, portion_unit,
    portion_count, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g,
    assistant_client_id
  on public.meal_entries
  for each row execute function public.mark_assistant_change();
create trigger mark_assistant_change
  before insert or update of weight_kg, measured_on, assistant_client_id on public.weight_entries
  for each row execute function public.mark_assistant_change();
-- save_workout() sets the name, weekdays and minutes on every edit, its exercises' too; archiving
-- sets active. The hold of premium (held) is the database's.
create trigger mark_assistant_change
  before insert or update of name, type, weekdays, estimated_minutes, active, assistant_client_id
  on public.workouts
  for each row execute function public.mark_assistant_change();
-- A log's own columns are the workout as it was done; a correction touches the mark only.
create trigger mark_assistant_change
  before insert or update of assistant_client_id on public.workout_logs
  for each row execute function public.mark_assistant_change();
create trigger mark_assistant_change
  before insert or update of calories, protein_g, carbs_g, fat_g, assistant_client_id
  on public.own_nutrition_targets
  for each row execute function public.mark_assistant_change();

-- Correcting a past workout rewrites its sets only (edit_workout_log(), 20261115180000_supersets.sql),
-- so the log's row is touched too, and its trigger marks who corrected it. As it was otherwise:
-- the app calls it unchanged (ADR 0157).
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

  -- The log's own row, so that its mark follows who corrected it, an assistant or the app: the
  -- mark_assistant_change trigger writes the value, and null here only touches the row.
  update public.workout_logs l
  set assistant_client_id = null
  where l.id = edit_workout_log.log_id;
end;
$$;

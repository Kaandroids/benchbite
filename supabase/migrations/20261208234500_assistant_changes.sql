-- Which assistant last added or changed a row (#848, ADR 0210): the connector may change the
-- user's meals, weight, workouts, targets and past workouts, and the app will show what an
-- assistant did (#849). Each row keeps the client_id of the assistant's token, which only Auth's
-- OAuth server gives (ADR 0207); a change from the app, or by the database itself, clears it, as
-- the row is then no longer as the assistant left it.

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

create trigger mark_assistant_change before insert or update on public.meal_entries
  for each row execute function public.mark_assistant_change();
create trigger mark_assistant_change before insert or update on public.weight_entries
  for each row execute function public.mark_assistant_change();
create trigger mark_assistant_change before insert or update on public.workouts
  for each row execute function public.mark_assistant_change();
create trigger mark_assistant_change before insert or update on public.workout_logs
  for each row execute function public.mark_assistant_change();
create trigger mark_assistant_change before insert or update on public.own_nutrition_targets
  for each row execute function public.mark_assistant_change();

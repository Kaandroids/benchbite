-- Body measurements beside the weight (#916, ADR 0222): waist, hips, chest, neck, upper arm,
-- thigh and calf in centimetres, and body fat in percent, one value of each a day.

create type public.body_measurement as enum (
  'waist', 'hips', 'chest', 'neck', 'upper_arm', 'thigh', 'calf', 'body_fat'
);

create table public.body_measurements (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind public.body_measurement not null,
  -- The user's local day, as for weights.
  measured_on date not null,
  -- Centimetres, or percent of the body's weight for body fat.
  value numeric(4, 1) not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, measured_on),
  constraint body_measurements_value_range check (
    case kind
      when 'body_fat' then value between 2 and 75
      else value between 10 and 250
    end
  )
);

-- Not a day still to come: a day ahead at most, for a user whose day began before the server's.
create function public.check_body_measurement_day()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.measured_on > current_date + 1 then
    raise exception 'A measurement cannot be logged ahead' using errcode = 'BB071';
  end if;
  return new;
end;
$$;

revoke execute on function public.check_body_measurement_day() from public, anon, authenticated;

create trigger body_measurements_check_day
  before insert or update of measured_on on public.body_measurements
  for each row execute function public.check_body_measurement_day();

create trigger body_measurements_updated_at
  before update on public.body_measurements
  for each row execute function extensions.moddatetime(updated_at);

-- Plain rows of one's own, so the app reads, logs, corrects and deletes them directly.
alter table public.body_measurements enable row level security;

create policy "Users read their own body measurements"
  on public.body_measurements for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Users log their own body measurements"
  on public.body_measurements for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Users correct their own body measurements"
  on public.body_measurements for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Users delete their own body measurements"
  on public.body_measurements for delete to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.body_measurements from anon, authenticated;
grant select, insert, delete on public.body_measurements to authenticated;
-- Not the owner. The kind and the day too, as an upsert sets every column it sends.
grant update (kind, measured_on, value) on public.body_measurements to authenticated;

-- Health data, as the weight: none is kept once the consent is withdrawn (ADR 0144).
create trigger body_measurements_need_health_consent
  before insert on public.body_measurements
  for each row execute function public.refuse_write_after_health_withdrawal();

-- As before (20261210120000_assistant_consents.sql), with the body measurements.
create or replace function public.export_tables()
returns table (name text, order_by text)
language sql
immutable
set search_path = ''
as $$
  values
    ('profiles', 'user_id'),
    ('goals', 'user_id'),
    ('weight_entries', 'measured_on'),
    ('body_measurements', 'measured_on'),
    ('own_nutrition_targets', 'user_id'),
    ('day_nutrition_targets', 'day'),
    ('applied_plans', 'user_id'),
    ('workouts', 'id'),
    ('workout_exercises', 'id'),
    ('workout_alternatives', 'id'),
    ('workout_moves', 'id'),
    ('planned_days', 'day'),
    ('planned_days_kept', 'user_id'),
    ('workout_logs', 'id'),
    ('logged_sets', 'id'),
    ('outside_workouts', 'started_at'),
    ('meal_entries', 'id'),
    ('water_days', 'day'),
    ('step_days', 'day'),
    ('streak_days', 'day'),
    ('user_streaks', 'user_id'),
    ('custom_foods', 'id'),
    ('favourite_foods', 'id'),
    ('coach_notes', 'id'),
    ('coach_meal_cards', 'id'),
    ('coach_proposals', 'id'),
    ('health_data_consents', 'id'),
    ('health_data_consent_withdrawals', 'id'),
    ('ai_consents', 'id'),
    ('ai_consent_withdrawals', 'id'),
    ('ai_usage', 'created_at'),
    ('health_app_consents', 'id'),
    ('health_app_consent_withdrawals', 'id'),
    ('assistant_consents', 'id'),
    ('assistant_consent_withdrawals', 'id'),
    ('terms_acceptances', 'id'),
    ('subscriptions', 'user_id'),
    ('trials', 'id'),
    ('password_changes', 'changed_at');
$$;

-- As before (20261124160000_export_from_storage.sql), and the body measurements are deleted too.
create or replace function public.withdraw_health_consent_of(user_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  -- Named apart from the tables' columns, so that queries cannot confuse the two.
  owner_id uuid := withdraw_health_consent_of.user_id;
begin
  -- In the order other writes take them, the limits first (save_workout()), so that the two never
  -- wait for each other. After a write being made now, which this then deletes, or before it,
  -- which is then refused.
  perform public.lock_user_limits(owner_id);
  perform public.lock_health_consent(owner_id);
  if not public.has_health_consent(owner_id) then
    raise exception 'There is no health data consent to withdraw' using errcode = 'BB062';
  end if;

  perform public.end_ai_consent(owner_id);
  -- Reading the store rests on this consent too: it ends with it.
  perform public.end_health_app_consent(owner_id);
  -- And the export of the data it held, removed once this commits (ADR 0169). A request that cannot
  -- be sent is only warned of, so that it never stops the withdrawal; the daily purge catches it.
  begin
    perform public.call_scheduled_function(
      'purge-data-exports', jsonb_build_object('userId', owner_id), 10000
    );
  exception when others then
    raise warning 'purge-data-exports is not called: %', sqlerrm;
  end;

  delete from public.meal_entries m where m.user_id = owner_id;
  -- After the meals, whose delete records them here.
  delete from public.removed_meal_entries r where r.user_id = owner_id;
  delete from public.water_days w where w.user_id = owner_id;
  delete from public.step_days s where s.user_id = owner_id;

  delete from public.workout_logs l where l.user_id = owner_id;
  delete from public.outside_workouts o where o.user_id = owner_id;
  delete from public.workout_moves m where m.user_id = owner_id;
  delete from public.workouts w where w.user_id = owner_id;
  delete from public.planned_days_kept k where k.user_id = owner_id;
  delete from public.planned_days d where d.user_id = owner_id;
  delete from public.applied_plans a where a.user_id = owner_id;

  delete from public.day_nutrition_targets d where d.user_id = owner_id;
  delete from public.own_nutrition_targets o where o.user_id = owner_id;
  delete from public.streak_days s where s.user_id = owner_id;
  delete from public.user_streaks s where s.user_id = owner_id;
  delete from public.body_measurements b where b.user_id = owner_id;
  delete from public.weight_entries w where w.user_id = owner_id;
  delete from public.goals g where g.user_id = owner_id;
  delete from public.profiles p where p.user_id = owner_id;

  -- Last, as deleting workouts writes their planned days, which the withdrawal would refuse.
  insert into public.health_data_consent_withdrawals (user_id) values (owner_id);
end;
$$;

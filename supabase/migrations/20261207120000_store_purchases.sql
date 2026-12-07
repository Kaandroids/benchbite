-- Premium bought in the stores, through RevenueCat (#434, ADR 0200): the revenuecat-webhook
-- function writes what RevenueCat says of a user's premium with apply_store_plan(), or ends it with
-- end_store_plan() when RevenueCat has none, and each trial a store starts with record_trial().
-- Trials are kept for good in `trials` (ADR 0183), and plan_summary() reads whether the user had
-- one from there, not from the current subscription.

-- Where a trial was had: one of the stores, or given by hand, as a plan in development or the
-- subscriptions there were before this record (ADR 0183). The website's comes with direct sales.
create type public.trial_channel as enum ('app_store', 'play_store', 'by_hand');

-- Every trial an account has had, never removed while the account exists. An account has one as a
-- rule; a second store account can start a second, which is honoured (ADR 0183) and kept too, so
-- that how often it happens can be counted (#777).
create table public.trials (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  channel public.trial_channel not null,
  started_at timestamptz not null,
  -- The store's original transaction, which a store trial is known by, so that it is kept once
  -- however often RevenueCat reports it; null for one given by hand.
  store_transaction text,
  created_at timestamptz not null default now(),
  unique (channel, store_transaction)
);

create index trials_user_id_idx on public.trials (user_id);

-- Written only by the functions below, as the service role calls them; read only by
-- plan_summary() and the data export. No client reads or writes it.
alter table public.trials enable row level security;
revoke all on public.trials from anon, authenticated;

-- Every subscription there is counts as the trial had, so that no account that had a plan is
-- offered the trial again; all were given by hand, as no store sold one yet.
insert into public.trials (user_id, channel, started_at)
select s.user_id, 'by_hand', s.period_start from public.subscriptions s;

-- Keeps a trial `user_id` started in `channel` at `started_at`, once per store transaction. Gives
-- false for an id that is no account, or a guest's, which cannot buy (ADR 0078).
create function public.record_trial(
  user_id uuid,
  channel public.trial_channel,
  started_at timestamptz,
  store_transaction text default null
)
returns boolean
language plpgsql
-- Reads whether the id is an account, which only the auth schema's owner may.
security definer
set search_path = ''
as $$
begin
  if not exists (
    select from auth.users u where u.id = record_trial.user_id and not u.is_anonymous
  ) then
    return false;
  end if;
  insert into public.trials (user_id, channel, started_at, store_transaction)
  values (record_trial.user_id, record_trial.channel, record_trial.started_at, record_trial.store_transaction)
  on conflict on constraint trials_channel_store_transaction_key do nothing;
  return true;
end;
$$;

-- As before (20261103150000_dev_set_plan.sql), and a trial given by hand is kept as one had.
create or replace function public.give_plan_by_hand(
  user_id uuid,
  plan public.plan,
  starts timestamptz,
  ends timestamptz,
  billing public.billing_period
)
returns void
language plpgsql
set search_path = ''
as $$
begin
  insert into public.subscriptions as s
    (user_id, plan, period_start, period_end, billing, source)
  values (give_plan_by_hand.user_id, give_plan_by_hand.plan, starts, ends, give_plan_by_hand.billing, 'manual')
  on conflict on constraint subscriptions_pkey do update set
    plan = excluded.plan,
    period_start = excluded.period_start,
    period_end = excluded.period_end,
    billing = excluded.billing,
    source = excluded.source;
  if give_plan_by_hand.plan = 'trial' then
    perform public.record_trial(give_plan_by_hand.user_id, 'by_hand', starts);
  end if;
end;
$$;

-- Writes what the store says of `user_id`'s premium: the plan of its current or last period, the
-- trial or premium, how it is billed, and when the period started and ends; a period that has
-- ended stays as it is and ends the plan. A plan given by hand that lasts longer is kept, so that a
-- purchase cannot shorten it, as for App Review's account. Gives false for an id that is no
-- account, or a guest's.
create function public.apply_store_plan(
  user_id uuid,
  plan public.plan,
  billing public.billing_period,
  starts timestamptz,
  ends timestamptz
)
returns boolean
language plpgsql
-- Reads whether the id is an account, which only the auth schema's owner may.
security definer
set search_path = ''
as $$
declare
  current public.subscriptions;
begin
  if not exists (
    select from auth.users u where u.id = apply_store_plan.user_id and not u.is_anonymous
  ) then
    return false;
  end if;
  select * into current from public.subscriptions s
    where s.user_id = apply_store_plan.user_id for update;
  if current.source = 'manual' and current.period_end >= ends then
    return true;
  end if;
  insert into public.subscriptions as s
    (user_id, plan, period_start, period_end, billing, source)
  values (
    apply_store_plan.user_id, apply_store_plan.plan, starts,
    -- A refund can end a period the moment it starts; it still has to end after it.
    greatest(ends, starts + interval '1 second'), apply_store_plan.billing, 'revenuecat'
  )
  on conflict on constraint subscriptions_pkey do update set
    plan = excluded.plan,
    period_start = excluded.period_start,
    period_end = excluded.period_end,
    billing = excluded.billing,
    source = excluded.source;
  return true;
end;
$$;

-- Ends now the plan from the store of `user_id`, for whom the store has no premium; a plan given by
-- hand is left as it is. Gives false for an id that is no account, or a guest's.
create function public.end_store_plan(user_id uuid)
returns boolean
language plpgsql
-- Reads whether the id is an account, which only the auth schema's owner may.
security definer
set search_path = ''
as $$
begin
  if not exists (
    select from auth.users u where u.id = end_store_plan.user_id and not u.is_anonymous
  ) then
    return false;
  end if;
  update public.subscriptions s set period_end = greatest(s.period_start + interval '1 second', now())
    where s.user_id = end_store_plan.user_id and s.source = 'revenuecat' and s.period_end > now();
  return true;
end;
$$;

-- As before (20261103160000_plan_summary.sql), and the trial is had once `trials` keeps one, or
-- once the user had any plan.
create or replace function public.plan_summary()
returns public.plan_summary
language plpgsql
stable
-- Reads the AI windows, the plans, the calls and the trials, which callers may not.
security definer
set search_path = ''
as $$
declare
  windows public.ai_windows;
  subscription public.subscriptions;
  result public.plan_summary;
begin
  if (select auth.uid()) is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  windows := public.ai_windows((select auth.uid()));
  result.plan := windows.plan;
  result.account_required := public.is_guest();
  -- A trial had, or any plan: a period of premium uses up the trial too, and a subscription's row,
  -- replaced as the plan changes, is never removed.
  result.had_trial :=
    exists (select from public.trials t where t.user_id = (select auth.uid()))
    or exists (select from public.subscriptions s where s.user_id = (select auth.uid()));
  select * into subscription from public.subscriptions s where s.user_id = (select auth.uid());
  if windows.plan = 'free' then
    result.photos_per_week := windows.weekly_count;
    result.photos_left :=
      case when result.account_required then 0 else public.free_count_left(windows) end;
    result.photos_reset_at := upper(windows.free_week);
    return result;
  end if;

  result.billing := subscription.billing;
  result.period_left := public.share_left(windows.period_used_usd, windows.budget_usd);
  -- A week only when the plan has one apart from its period: the trial's week is its period.
  if windows.weekly_budget_usd is not null and windows.week <> windows.period then
    result.week_left := public.share_left(
      windows.weekly_budget_usd - public.week_room(windows), windows.weekly_budget_usd
    );
    result.week_resets_at := upper(windows.week);
  end if;
  if public.in_grace(windows) then
    result.week_resets_at := null;
  else
    result.period_end := subscription.period_end;
    result.period_resets_at := upper(windows.period);
  end if;
  return result;
end;
$$;

-- As before (20261124140000_export_ai_usage_and_media.sql), with the trials the user had.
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
    ('terms_acceptances', 'id'),
    ('subscriptions', 'user_id'),
    ('trials', 'id'),
    ('password_changes', 'changed_at');
$$;

revoke all on function public.record_trial(uuid, public.trial_channel, timestamptz, text)
  from public, anon, authenticated;
grant execute on function public.record_trial(uuid, public.trial_channel, timestamptz, text)
  to service_role;
revoke all on function public.end_store_plan(uuid) from public, anon, authenticated;
grant execute on function public.end_store_plan(uuid) to service_role;
revoke all on function public.apply_store_plan(uuid, public.plan, public.billing_period, timestamptz, timestamptz)
  from public, anon, authenticated;
grant execute on function public.apply_store_plan(uuid, public.plan, public.billing_period, timestamptz, timestamptz)
  to service_role;

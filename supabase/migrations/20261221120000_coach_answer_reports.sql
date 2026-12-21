-- Users report an answer of Bite's (#944, ADR 0231): why, from a fixed list, and in their own words
-- if they like. A report goes with the answer it is about, so with its chat, as the chat's time
-- ends or the user deletes it, and with the user's account.

create type public.coach_answer_report_reason as enum ('harmful', 'wrong', 'offensive', 'other');

create table public.coach_answer_reports (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- One of Bite's answers, in a chat of the user's own, which the policy below checks.
  message_id bigint not null references public.coach_messages (id) on delete cascade,
  reason public.coach_answer_report_reason not null,
  note text check (char_length(note) <= 1000 and length(trim(note)) > 0),
  created_at timestamptz not null default now(),
  -- An answer is reported once: a second report of it is refused, which the app takes as sent.
  unique (message_id)
);

create index coach_answer_reports_user_id_idx on public.coach_answer_reports (user_id);

-- Users only send reports, about Bite's answers in their own chats; they neither read, change nor
-- delete them. Reports are read where the answers are reviewed, with the service role.
alter table public.coach_answer_reports enable row level security;

create policy "Users report Bite's answers in their own chats"
  on public.coach_answer_reports for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.coach_messages m
      join public.coach_threads t on t.id = m.thread_id
      where m.id = message_id and m.role = 'bite' and t.user_id = (select auth.uid())
    )
  );

revoke all on public.coach_answer_reports from anon, authenticated;
grant insert (message_id, reason, note) on public.coach_answer_reports to authenticated;

-- As before (20261215180000_body_measurements.sql), with the reports of Bite's answers: an access
-- request covers what the user sent.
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
    ('coach_answer_reports', 'id'),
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

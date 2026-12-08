-- Bite and a connected assistant do the same (ADR 0211): Bite proposes the weight of a day, a new
-- workout, archiving one, and a workout's name, days, sets, targets and rest, each applied and
-- undone through the app's functions; the assistant adds and switches alternatives, saves a recipe
-- and changes the favourites, checked as Bite's proposals are.
begin;
create extension if not exists pgtap with schema extensions;

select plan(37);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com');
insert into public.ai_consents (user_id, consent_version)
select id, (select version from public.current_agreement('ai_consent')) from auth.users
where id not in (select user_id from public.ai_consents);
-- Premium, which archiving comes with.
insert into public.subscriptions (user_id, plan, period_start, period_end, billing, source)
  values ('00000000-0000-0000-0000-00000000000a', 'premium', now() - interval '1 day',
    now() + interval '29 days', 'monthly', 'manual');

create function pg_temp.sign_in(user_id uuid, role text default 'authenticated')
returns void language sql as $$
  select set_config('role', role, true),
    set_config('request.jwt.claims', json_strip_nulls(json_build_object(
      'sub', user_id, 'role', role,
      'client_id', case when role = 'assistant' then '11111111-1111-1111-1111-111111111111' end
    ))::text, true);
$$;
create temporary table ids (name text primary key, id bigint) on commit drop;
grant select, insert on ids to authenticated, assistant;
create function pg_temp.id(key text) returns bigint language sql as $$
  select id from ids where name = key;
$$;
create function pg_temp.propose(kind public.coach_proposal_kind, change jsonb) returns bigint
language sql as $$
  select public.propose_coach_change(pg_temp.id('thread'), kind, change, current_date);
$$;
create function pg_temp.decide(proposal bigint, decision public.coach_proposal_decision)
returns public.coach_proposal_status language sql as $$
  select public.decide_coach_proposal(proposal, decision, current_date);
$$;
create function pg_temp.workout(name text) returns jsonb language sql as $$
  select jsonb_build_object('name', name, 'weekdays', '[2, 5]'::jsonb, 'exercises', jsonb_build_array(
    jsonb_build_object('exerciseId', 'Barbell_Bench_Press_-_Medium_Grip', 'sets', 3,
      'target', jsonb_build_object('reps', jsonb_build_object('min', 8, 'max', 12)),
      'restSeconds', 120, 'setTargets', '[{"weightKg": 60, "reps": 10}]'::jsonb),
    jsonb_build_object('exerciseId', 'Plank', 'sets', 3,
      'target', jsonb_build_object('seconds', 45), 'restSeconds', 60)));
$$;
grant execute on all functions in schema pg_temp to public;

insert into public.coach_threads (user_id) values ('00000000-0000-0000-0000-00000000000a');
insert into ids select 'thread', max(id) from public.coach_threads;

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
insert into ids select 'upper', public.save_workout(pg_temp.workout('Upper'), current_date);

-- The weight of today: proposed, applied, undone to none.
insert into ids select 'weight', pg_temp.propose('weight', '{"weightKg": 82.4}');
select is(
  (select count(*)::int from public.weight_entries where user_id = '00000000-0000-0000-0000-00000000000a'),
  0,
  'Proposing a weight logs nothing'
);
select is(pg_temp.decide(pg_temp.id('weight'), 'apply'), 'applied'::public.coach_proposal_status,
  'The weight is applied');
select is(
  (select weight_kg from public.weight_entries
   where user_id = '00000000-0000-0000-0000-00000000000a' and measured_on = current_date),
  82.4::numeric,
  'as log_weight() logs it, today'
);
select is(pg_temp.decide(pg_temp.id('weight'), 'undo'), 'undone'::public.coach_proposal_status,
  'and undone');
select is(
  (select count(*)::int from public.weight_entries where user_id = '00000000-0000-0000-0000-00000000000a'),
  0,
  'to no weight, as there was none'
);
insert into ids select 'late weight', pg_temp.propose('weight', '{"weightKg": 82.0}');
select throws_ok(
  $$ select public.decide_coach_proposal(pg_temp.id('late weight'), 'apply', current_date + 1) $$,
  'BB036', null,
  'A weight applied on a later day is out of date, as its card says today'
);
select throws_ok(
  $$ select pg_temp.propose('weight', '{"weightKg": "heavy"}') $$,
  '22023', null,
  'A weight is a number'
);

-- A new workout: saved on applying, deleted on undoing.
insert into ids select 'new', pg_temp.propose('new_workout', pg_temp.workout(' Pull '));
select is(
  (select count(*)::int from public.workouts where name = 'Pull'),
  0,
  'Proposing a workout saves none'
);
select is(pg_temp.decide(pg_temp.id('new'), 'apply'), 'applied'::public.coach_proposal_status,
  'The new workout is applied');
select is(
  (select count(*)::int from public.workouts
   where name = 'Pull' and active and user_id = '00000000-0000-0000-0000-00000000000a'),
  1,
  'and saved, its name trimmed'
);
select is(pg_temp.decide(pg_temp.id('new'), 'undo'), 'undone'::public.coach_proposal_status,
  'and undone');
select is(
  (select count(*)::int from public.workouts where name = 'Pull'),
  0,
  'deleted again'
);
-- One the user changed since it was applied is theirs: undoing it is refused, as for other kinds.
insert into ids select 'edited', pg_temp.propose('new_workout', pg_temp.workout('Push'));
select pg_temp.decide(pg_temp.id('edited'), 'apply');
-- As the app's editor saves it, by another day.
reset role;
update public.workouts set weekdays = '{1}' where name = 'Push';
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select throws_ok(
  $$ select pg_temp.decide(pg_temp.id('edited'), 'undo') $$,
  'BB035', null,
  'A new workout changed since it was applied is not deleted by undoing'
);
select throws_ok(
  $$ select pg_temp.propose('new_workout', '{"name": "Empty", "weekdays": [], "exercises": []}') $$,
  '22023', null,
  'A new workout has exercises'
);

-- Archiving: out of the plan, and back on undoing.
insert into ids select 'archive', pg_temp.propose('workout_archive',
  jsonb_build_object('workoutId', pg_temp.id('upper')));
select is(pg_temp.decide(pg_temp.id('archive'), 'apply'), 'applied'::public.coach_proposal_status,
  'Archiving is applied');
select is((select active from public.workouts where id = pg_temp.id('upper')), false,
  'and the workout is archived');
select throws_ok(
  $$ select pg_temp.propose('workout_archive', jsonb_build_object('workoutId', pg_temp.id('upper'))) $$,
  'BB006', null,
  'An archived workout is not proposed for archiving'
);
select is(pg_temp.decide(pg_temp.id('archive'), 'undo'), 'undone'::public.coach_proposal_status,
  'Undone');
select is((select active from public.workouts where id = pg_temp.id('upper')), true,
  'it is back in the plan');

-- A workout's name, days, sets, range and rest, as change_workout() changes them.
insert into ids select 'change', public.propose_coach_workouts(pg_temp.id('thread'), jsonb_build_array(
  jsonb_build_object('workoutId', pg_temp.id('upper'), 'name', 'Upper B', 'weekdays', '[3, 6]'::jsonb,
    'adjust', jsonb_build_array(jsonb_build_object(
      'exerciseId', 'Barbell_Bench_Press_-_Medium_Grip', 'sets', 4, 'restSeconds', 150,
      'target', jsonb_build_object('reps', jsonb_build_object('min', 4, 'max', 6)))))
), current_date);
select is(pg_temp.decide(pg_temp.id('change'), 'apply'), 'applied'::public.coach_proposal_status,
  'A change of name, days and an exercise is applied');
select results_eq(
  $$ select w.name, w.weekdays::int[], e.sets::int, e.target_reps_min::int, e.rest_seconds::int,
       jsonb_array_length(e.set_targets)
     from public.workouts w join public.workout_exercises e on e.workout_id = w.id
     where w.id = pg_temp.id('upper') and e.position = 0 $$,
  $$ values ('Upper B', array[3, 6], 4, 4, 150, 4) $$,
  'with the sets'' own targets kept for each set'
);

-- An assistant: an alternative from the one in use, put in use, and switched back.
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a', 'assistant');
select lives_ok(
  $$ select public.apply_assistant_change('alternative', jsonb_build_object(
       'workoutId', pg_temp.id('upper'), 'name', 'Home', 'currentName', 'Gym',
       'edit', '{"swaps": [{"replace": "Barbell_Bench_Press_-_Medium_Grip", "with": "Pushups",
         "sets": 3, "target": {"reps": {"min": 10, "max": 20}}}]}'::jsonb), current_date) $$,
  'An assistant adds an alternative'
);
select results_eq(
  $$ select name, in_use from public.workout_alternatives
     where workout_id = pg_temp.id('upper') order by position $$,
  $$ values ('Gym'::text, false), ('Home', true) $$,
  'put in use, the one before named'
);
select throws_ok(
  $$ select public.apply_assistant_change('alternative', jsonb_build_object(
       'workoutId', pg_temp.id('upper'), 'name', 'gym', 'edit', '{"remove": ["Plank"]}'::jsonb),
       current_date) $$,
  'BB049', null,
  'An alternative of a name the workout has is refused, as Bite''s'
);
select lives_ok(
  $$ select public.apply_assistant_change('alternative_switch', jsonb_build_object(
       'workoutId', pg_temp.id('upper'),
       'alternativeId', (select id from public.workout_alternatives
         where workout_id = pg_temp.id('upper') and name = 'Gym')), current_date) $$,
  'An assistant switches back'
);

-- A recipe and the favourites, as Bite's are saved.
select lives_ok(
  $$ select public.apply_assistant_change('recipe', '{"name": "Porridge", "servings": 2,
       "servingUnit": "bowl", "ingredients": [{"foodId": "C133000", "grams": 100}]}', current_date) $$,
  'An assistant saves a recipe'
);
select throws_ok(
  $$ select public.apply_assistant_change('recipe', '{"name": "porridge", "servings": 1,
       "servingUnit": "bowl", "ingredients": [{"foodId": "C133000", "grams": 50}]}', current_date) $$,
  'BB068', null,
  'not one of a name the user has'
);
select lives_ok(
  $$ select public.apply_assistant_change('favourites', '{"add": [{"foodId": "C133000"}]}', current_date) $$,
  'An assistant adds a favourite'
);
-- The heart rate's zones by the highest heart rate, never by the estimate from the age.
reset role;
insert into public.profiles (user_id, sex, birth_year, height_cm, weight_unit, height_unit,
  activity_level, experience, training_setup, training_days, session_minutes,
  onboarding_completed_at)
values ('00000000-0000-0000-0000-00000000000a', 'female', 1987, 165, 'kg', 'cm', 'sedentary',
  'beginner', 'gym', '{1,3,5}', 60, now());
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a', 'assistant');
select is(
  (select count(*)::int from public.max_heart_rate()),
  0,
  'An assistant gets no highest heart rate estimated from the age'
);
reset role;
-- Below the estimate of 1987's, about 181: the assistant gets it all the same.
insert into public.workout_logs (user_id, name, started_at, finished_at, started_on, heart_rate_max)
  values ('00000000-0000-0000-0000-00000000000a', 'Easy', now() - interval '2 hours',
    now() - interval '1 hour', current_date, 150);
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a', 'assistant');
select results_eq(
  $$ select bpm, measured from public.max_heart_rate() $$,
  $$ values (150, true) $$,
  'but the highest a workout measured, below the estimate too, which tells nothing of the age'
);
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select is(
  (select count(*)::int from public.max_heart_rate()),
  1,
  'as the app still gets the estimate too'
);
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a', 'assistant');
select throws_ok(
  $$ select birth_year from public.profiles $$,
  '42501', null,
  'but not the age it is estimated from'
);
-- Never another user's: their workout, alternative or own food.
reset role;
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b');
insert into ids select 'b workout', public.save_workout(pg_temp.workout('Theirs'), current_date);
insert into ids select 'b alternative', public.add_workout_alternative(
  pg_temp.id('b workout'), current_date, 'Away', '[{"exerciseId": "Plank", "sets": 3,
    "target": {"seconds": 45}, "restSeconds": 60}]');
reset role;
insert into public.custom_foods (user_id, name, kcal, protein_g, carbs_g, fat_g) values
  ('00000000-0000-0000-0000-00000000000b', 'Their stock', 10, 1, 1, 0);
insert into ids select 'b food', max(id) from public.custom_foods;
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a', 'assistant');
select throws_ok(
  $$ select public.apply_assistant_change('alternative', jsonb_build_object(
       'workoutId', pg_temp.id('b workout'), 'name', 'Mine',
       'edit', '{"remove": ["Plank"]}'::jsonb), current_date) $$,
  'BB006', null,
  'An assistant adds no alternative to another user''s workout'
);
select throws_ok(
  $$ select public.apply_assistant_change('alternative_switch', jsonb_build_object(
       'workoutId', pg_temp.id('b workout'), 'alternativeId', pg_temp.id('b alternative')),
       current_date) $$,
  'BB006', null,
  'nor switches theirs'
);
select throws_ok(
  $$ select public.apply_assistant_change('favourites',
       jsonb_build_object('add', jsonb_build_array(jsonb_build_object('customFoodId', pg_temp.id('b food')))),
       current_date) $$,
  'BB070', null,
  'nor makes their food a favourite'
);
select ok(
  not has_function_privilege('anon', 'public.apply_assistant_change(public.coach_proposal_kind, jsonb, date)', 'execute')
    and not has_function_privilege('authenticated', 'public.apply_assistant_change(public.coach_proposal_kind, jsonb, date)', 'execute'),
  'Only an assistant applies its changes so'
);
select throws_ok(
  $$ select public.apply_assistant_change('weight', '{"weightKg": 80}', current_date) $$,
  '22023', null,
  'and changes nothing else through it'
);

select * from finish();
rollback;

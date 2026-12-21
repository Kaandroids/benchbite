-- Own calories at or above the user's calorie floor (#946, ADR 0232): refused under it, however
-- they are written; own targets set under it before are kept, and can still be left out of use.
begin;
create extension if not exists pgtap with schema extensions;

select plan(15);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com'),
  ('00000000-0000-0000-0000-00000000000c', 'c@example.com');
insert into public.profiles (user_id, sex, birth_year, height_cm, weight_unit, height_unit,
  activity_level, experience, training_setup, training_days, session_minutes,
  onboarding_completed_at)
values
  ('00000000-0000-0000-0000-00000000000a', 'male', 1990, 180, 'kg', 'cm', 'moderate',
    'beginner', 'gym', '{1,3,5}', 60, now()),
  ('00000000-0000-0000-0000-00000000000b', 'female', 1990, 165, 'kg', 'cm', 'light',
    'beginner', 'gym', '{1,3,5}', 60, now());

create function pg_temp.sign_in(user_id uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated')::text, true);
$$;
grant execute on all functions in schema pg_temp to public;

-- A man's floor is 1,500 kcal.
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select throws_ok(
  $$ select public.save_own_nutrition_targets(
       '{"calories": 1490, "proteinG": 120, "carbsG": 150, "fatG": 40, "inUse": true}', current_date) $$,
  'BB037', null,
  'Own calories under the floor are refused when saved'
);
select throws_ok(
  $$ insert into public.own_nutrition_targets (calories, protein_g, carbs_g, fat_g)
     values (900, 60, 80, 20) $$,
  'BB037', null,
  'and when written to the table, as the grants allow'
);
select lives_ok(
  $$ select public.save_own_nutrition_targets(
       '{"calories": 1500, "proteinG": 120, "carbsG": 150, "fatG": 40, "inUse": true}', current_date) $$,
  'Own calories at the floor are saved'
);
select throws_ok(
  $$ update public.own_nutrition_targets set calories = 1499 $$,
  'BB037', null,
  'and cannot be lowered under it'
);

-- A woman's floor is 1,200 kcal.
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b');
select throws_ok(
  $$ select public.save_own_nutrition_targets(
       '{"calories": 1199, "proteinG": 90, "carbsG": 120, "fatG": 35, "inUse": true}', current_date) $$,
  'BB037', null,
  'The floor is the user''s own'
);
select lives_ok(
  $$ select public.save_own_nutrition_targets(
       '{"calories": 1250, "proteinG": 90, "carbsG": 120, "fatG": 35, "inUse": true}', current_date) $$,
  'so that 1,250 kcal suit a woman'
);

-- Without a profile, the midpoint of 1,350 kcal.
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000c');
select throws_ok(
  $$ insert into public.own_nutrition_targets (calories, protein_g, carbs_g, fat_g)
     values (1349, 90, 120, 35) $$,
  'BB037', null,
  'Without a sex, the floor is the midpoint'
);
select lives_ok(
  $$ insert into public.own_nutrition_targets (calories, protein_g, carbs_g, fat_g)
     values (1350, 90, 120, 35) $$,
  'which is allowed'
);

-- Own targets under the floor from before: here by a new sex, whose floor is higher.
reset role;
select lives_ok(
  $$ update public.profiles set sex = 'male' where user_id = '00000000-0000-0000-0000-00000000000b' $$,
  'A new sex is saved, whatever the own calories'
);
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b');
select lives_ok(
  $$ select public.use_calculated_nutrition_targets(current_date) $$,
  'Own targets under the floor can be left out of use'
);
select lives_ok(
  $$ update public.own_nutrition_targets set in_use = true $$,
  'and put back in use, as they are kept'
);
select is(
  (select calories from public.my_nutrition_targets()),
  1250,
  'and keep counting as they were set'
);
select throws_ok(
  $$ select public.save_own_nutrition_targets(
       '{"calories": 1250, "proteinG": 90, "carbsG": 120, "fatG": 35, "inUse": true}', current_date) $$,
  'BB037', null,
  'but cannot be saved again under the floor'
);

-- Bite's change over them cannot be undone back under the floor (ADR 0232).
reset role;
insert into public.ai_consents (user_id, consent_version)
values ('00000000-0000-0000-0000-00000000000b',
  (select version from public.current_agreement('ai_consent')));
insert into public.coach_threads (user_id) values ('00000000-0000-0000-0000-00000000000b');
create temporary table proposal on commit drop as
  select null::bigint as id;
grant select, update on proposal to authenticated;
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b');
update proposal set id = public.propose_coach_change(
  (select max(id) from public.coach_threads), 'targets',
  '{"calories": 2000, "proteinG": 120, "carbsG": 250, "fatG": 60}', current_date);
select is(
  public.decide_coach_proposal((select id from proposal), 'apply', current_date)::text,
  'applied',
  'Bite''s targets at the floor are applied'
);
select throws_ok(
  $$ select public.decide_coach_proposal((select id from proposal), 'undo', current_date) $$,
  'BB037', null,
  'but not undone to the ones under it'
);

select * from finish();
rollback;

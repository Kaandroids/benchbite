-- The daily targets and what they rest on (#887, ADR 0212): the user's own or the calculated
-- ones, and the goal, pace and activity, not the floor nor the pace held to, which tell the sex and
-- a pregnancy; for the user and a connected assistant, each
-- of the caller's own; not for anyone signed out.
begin;
create extension if not exists pgtap with schema extensions;

select plan(6);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com');
insert into public.profiles (user_id, sex, birth_year, height_cm, weight_unit, height_unit,
  activity_level, experience, training_setup, training_days, session_minutes,
  onboarding_completed_at)
values ('00000000-0000-0000-0000-00000000000a', 'female', 1990, 165, 'kg', 'cm', 'light',
  'beginner', 'gym', '{1,3,5}', 60, now());
insert into public.goals (user_id, kind, target_weight_kg, weekly_pace_kg)
  values ('00000000-0000-0000-0000-00000000000a', 'lose_fat', 60, 0.5);
insert into public.weight_entries (user_id, measured_on, weight_kg)
  values ('00000000-0000-0000-0000-00000000000a', current_date, 70);

create function pg_temp.sign_in(user_id uuid, role text default 'authenticated')
returns void language sql as $$
  select set_config('role', role, true),
    set_config('request.jwt.claims', json_strip_nulls(json_build_object(
      'sub', user_id, 'role', role,
      'client_id', case when role = 'assistant' then '11111111-1111-1111-1111-111111111111' end
    ))::text, true);
$$;
grant execute on all functions in schema pg_temp to public;

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select is(
  (select to_jsonb(b) from public.nutrition_targets_basis() b),
  (select jsonb_build_object('calories', t.calories, 'protein_g', t.protein_g,
     'carbs_g', t.carbs_g, 'fat_g', t.fat_g, 'own', false,
     'goal', 'lose_fat', 'weekly_pace_kg', 0.5, 'target_weight_kg', 60,
     'activity_level', 'light')
   from public.my_nutrition_targets() t),
  'The calculated targets, with the goal, the pace and the activity, and nothing that tells the sex or a pregnancy'
);
select public.save_own_nutrition_targets(
  '{"calories": 1800, "proteinG": 130, "carbsG": 180, "fatG": 60, "inUse": true}', current_date);
select is(
  (select row(calories, protein_g, carbs_g, fat_g, own)::text from public.nutrition_targets_basis()),
  '(1800,130,180,60,t)',
  'The user''s own targets, marked as their own'
);

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a', 'assistant');
select is(
  (select calories from public.nutrition_targets_basis()),
  1800,
  'A connected assistant reads them'
);
select throws_ok(
  $$ select birth_year from public.profiles $$,
  '42501', null,
  'though not the year of birth from the profile'
);

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b');
select is(
  (select row(calories, own, goal)::text from public.nutrition_targets_basis()),
  (select row((public.my_nutrition_targets()).calories, false, null)::text),
  'Another user gets their own, not the first user''s'
);

reset role;
set local role anon;
select throws_ok(
  $$ select * from public.nutrition_targets_basis() $$,
  '42501', null,
  'Nobody signed out reads them'
);

select * from finish();
rollback;

-- A connected assistant adds, corrects and deletes the user's meals, an estimate of its own among
-- them, and logs their weight, as the app does, marked as its own (#848, ADR 0210); never another
-- user's.
begin;
create extension if not exists pgtap with schema extensions;

select plan(8);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com');

create function pg_temp.sign_in(user_id uuid, role text, client_id text default null)
returns void language sql as $$
  select set_config('role', role, true),
    set_config('request.jwt.claims', json_strip_nulls(json_build_object(
      'sub', user_id, 'role', role, 'client_id', client_id))::text, true);
$$;
-- Its helpers are called as the signed-in user, while new functions are closed to clients
-- (#529, ADR 0126): only they are opened, and go with the test's session.
grant execute on all functions in schema pg_temp to public;

-- User b's lunch, from the app.
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b', 'authenticated');
insert into public.meal_entries (day, meal, food_id, grams)
  values (current_date, 'lunch', (select id from public.foods limit 1), 100);

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a', 'assistant',
  '11111111-1111-1111-1111-111111111111');

select results_eq(
  $$ select created_food, custom_food_id is not null
     from public.log_meal_estimate(current_date, 'dinner', jsonb_build_array(
       jsonb_build_object('food_id', (select id from public.foods limit 1), 'grams', 200),
       jsonb_build_object('name', 'Lentil stew', 'grams', 350, 'kcal', 120, 'protein_g', 8,
         'carbs_g', 14, 'fat_g', 4))) $$,
  $$ values (false, false), (true, true) $$,
  'It logs a food of the library, and a meal it estimated as a new own food'
);
select results_eq(
  $$ select count(*)::int, count(*) filter (
       where assistant_client_id = '11111111-1111-1111-1111-111111111111')::int
     from public.meal_entries where day = current_date $$,
  $$ values (2, 2) $$,
  'It sees its user''s meals only, both marked as its own'
);

select lives_ok(
  $$ update public.meal_entries set grams = 250, meal = 'lunch'
     where day = current_date and food_id is not null $$,
  'It corrects a meal'
);
select is(
  (select grams from public.meal_entries where day = current_date and food_id is not null),
  250.0,
  'The meal has its new weight'
);
select lives_ok(
  $$ delete from public.meal_entries where day = current_date and custom_food_id is not null $$,
  'It deletes a meal'
);
select throws_ok(
  $$ update public.custom_foods set kcal = 1 $$,
  '42501', null,
  'It cannot change an own food'
);

select lives_ok(
  $$ select public.log_weight(81.5, current_date) $$,
  'It logs the user''s weight today'
);

-- User b's lunch is as it was.
reset role;
select results_eq(
  $$ select grams, assistant_client_id from public.meal_entries
     where user_id = '00000000-0000-0000-0000-00000000000b' $$,
  $$ values (100.0, null::uuid) $$,
  'Another user''s meals are out of its reach'
);

select * from finish();
rollback;

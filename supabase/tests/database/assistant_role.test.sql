-- An assistant's token gets the role `assistant`, which holds no rights of its own (#857,
-- ADR 0207): the hook changes only tokens with a client_id, and only Auth may call it.
begin;
create extension if not exists pgtap with schema extensions;

select plan(21);

select is(
  public.custom_access_token_hook(
    '{"user_id": "00000000-0000-0000-0000-00000000000a", "claims": {"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated", "client_id": "c"}}'
  ) -> 'claims' ->> 'role',
  'assistant',
  'A token with a client_id gets the role assistant'
);
select is(
  public.custom_access_token_hook(
    '{"claims": {"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated", "client_id": "c", "email": "a@example.com"}}'
  ) -> 'claims',
  '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "assistant", "client_id": "c", "email": "a@example.com"}'::jsonb,
  'Its other claims stay as Auth wrote them'
);
select is(
  public.custom_access_token_hook(
    '{"claims": {"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated", "is_anonymous": true}}'
  ),
  '{"claims": {"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated", "is_anonymous": true}}'::jsonb,
  'The app''s tokens, guests'' included, go out unchanged'
);

select ok(
  has_function_privilege('supabase_auth_admin', 'public.custom_access_token_hook(jsonb)', 'execute'),
  'Auth calls the hook'
);
select ok(
  not has_function_privilege('authenticated', 'public.custom_access_token_hook(jsonb)', 'execute')
    and not has_function_privilege('anon', 'public.custom_access_token_hook(jsonb)', 'execute')
    and not has_function_privilege('assistant', 'public.custom_access_token_hook(jsonb)', 'execute'),
  'No client calls it'
);

select ok(
  pg_has_role('authenticator', 'assistant', 'member'),
  'PostgREST can switch to the role'
);
select is(
  (select array_agg(c.relname || ' ' || w.kind order by c.relname, w.kind)
   from pg_class c
   join pg_namespace n on n.oid = c.relnamespace
   cross join lateral (values ('insert'), ('update'), ('delete')) w(kind)
   where n.nspname = 'public' and c.relkind in ('r', 'v', 'p')
     -- A column's insert or update counts; delete is the whole row's.
     and case w.kind
       when 'delete' then has_table_privilege('assistant', c.oid, 'delete')
       else has_any_column_privilege('assistant', c.oid, w.kind)
     end),
  array['body_measurements insert', 'body_measurements update', 'custom_foods insert',
    'meal_entries delete', 'meal_entries insert', 'meal_entries update'],
  'The role writes only the meals, an own food for an estimated one (ADR 0210) and the body measurements (ADR 0223)'
);
select is(
  (select array_agg(p.oid::regprocedure::text order by p.oid::regprocedure::text)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and has_function_privilege('assistant', p.oid, 'execute')),
  array[
    'apply_assistant_change(coach_proposal_kind,jsonb,date)', 'body_fat_days(date,date,jsonb)',
    'change_workout(bigint,jsonb,date)', 'check_app_version()', 'day_nutrition(date,date,date)',
    'day_training(date,date,date)',
    'fitted_food_values(numeric,numeric,numeric,numeric)', 'food_name_key(text)',
    'food_name_pattern(text)', 'food_search_term(text)', 'has_premium()',
    'is_loggable_day(date)', 'last_day_closed_to_logging()', 'list_favourite_foods(text)',
    'log_meal_estimate(date,meal,jsonb)', 'log_weight(numeric,date,date)', 'loggable_foods(text)',
    'max_heart_rate()', 'metric_target_kind(exercise_metric[])',
    'nutrition_targets_basis()', 'one_rep_max(numeric,integer)',
    'planned_workouts(date,date,date)', 'record_candidates(text)', 'record_history()',
    'save_own_targets_within_floor(jsonb,date)', 'save_workout(jsonb,date)',
    'search_foods(text,text,boolean)', 'set_workout_active(bigint,boolean,date)',
    'target_kind(exercises)',
    'training_history(date,date,date)'
  ],
  'The role calls only the functions of the connector (ADR 0208, ADR 0210, ADR 0211, ADR 0212, ADR 0223)'
);
select is(
  (select array_agg(attname::text order by attname) from pg_attribute
   where attrelid = 'public.profiles'::regclass and attnum > 0 and not attisdropped
     and has_column_privilege('assistant', 'public.profiles', attname, 'select')),
  array['height_unit', 'user_id', 'weight_unit'],
  'Of the profile it reads the units and its key only'
);
-- A policy for reading that a later migration replaces has to keep the role, or the connector
-- sees nothing there and no other test fails.
select is(
  (select array_agg(tablename::text order by tablename) from pg_policies
   where schemaname = 'public' and cmd = 'SELECT' and 'assistant' = any(roles)),
  array[
    'body_measurements', 'custom_foods', 'favourite_foods', 'logged_sets', 'meal_entries', 'profiles',
    'recipe_ingredients', 'recipes', 'weight_entries', 'workout_alternatives', 'workout_exercises',
    'workout_logs', 'workouts'
  ],
  'Each table it reads as the user keeps the role in its policy for reading'
);
select ok(
  (select bool_and(roles && array['anon', 'assistant']::name[]) from pg_policies
   where schemaname = 'public' and tablename = 'exercises' and cmd = 'SELECT'),
  'The exercises, the library and the user''s own, reach it through anon (ADR 0208)'
);
select is(
  (select count(*)::int from pg_policies
   where schemaname = 'storage' and roles && array['anon', 'assistant', 'public']::name[]),
  0,
  'No file in Storage is open to it'
);

-- It reads as the user it acts for, and only that user's rows.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com');
insert into public.weight_entries (user_id, measured_on, weight_kg)
select u, current_date, 80 from unnest(array[
  '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b'
]::uuid[]) u;
-- A recipe each, whose ingredients are the user's through the recipe.
insert into public.recipes (user_id, name, servings, serving_unit)
select u, 'Porridge', 1, 'bowl' from unnest(array[
  '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b'
]::uuid[]) u;
insert into public.recipe_ingredients (recipe_id, position, food_id, grams)
select id, 0, (select id from public.foods limit 1), 50 from public.recipes
where user_id in ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b');
set local role assistant;
set local request.jwt.claims =
  '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "assistant", "client_id": "c"}';
select results_eq(
  'select user_id from public.weight_entries',
  $$ values ('00000000-0000-0000-0000-00000000000a'::uuid) $$,
  'It reads its user''s rows, not another''s'
);
select results_eq(
  'select r.user_id from public.recipe_ingredients i join public.recipes r on r.id = i.recipe_id',
  $$ values ('00000000-0000-0000-0000-00000000000a'::uuid) $$,
  'Its recipes'' ingredients too, which are the user''s through the recipe'
);
-- Each read the tools make runs as the role, with every function it calls inside: a grant missing
-- there fails only when it is called, as metric_target_kind(), inside target_kind(), did (#847).
select lives_ok(
  $$ select public.planned_workouts(current_date - 7, current_date, current_date),
       public.day_training(current_date - 7, current_date, current_date),
       public.day_nutrition(current_date - 7, current_date, current_date),
       (select count(*) from public.training_history(current_date - 7, current_date, current_date)) $$,
  'It reads the days of the plan, of training and of eating'
);
select lives_ok('select * from public.record_history()', 'It reads the records');
select lives_ok(
  $$ select * from public.search_foods('en', 'oat', true) $$,
  'It searches the foods, its own included'
);
select lives_ok('select * from public.list_favourite_foods(''en'')', 'It reads the favourites');
select lives_ok(
  'select e.id, public.target_kind(e) from public.exercises e limit 5',
  'It reads the kind of target of the exercises'
);
select lives_ok(
  $$ select w.id, we.exercise_id, wa.exercises from public.workouts w
       left join public.workout_exercises we on we.workout_id = w.id
       left join public.workout_alternatives wa on wa.workout_id = w.id;
     select m.id, c.name, r.name from public.meal_entries m
       left join public.custom_foods c on c.id = m.custom_food_id
       left join public.recipes r on r.id = m.recipe_id;
     select food_id, language, name from public.food_names limit 1;
     select exercise_id, name from public.exercise_translations limit 1;
     select weight_unit from public.profiles $$,
  'It reads the tables the tools read'
);
select throws_ok(
  'delete from public.weight_entries',
  '42501', null,
  'It cannot delete them'
);
reset role;

select * from finish();
rollback;

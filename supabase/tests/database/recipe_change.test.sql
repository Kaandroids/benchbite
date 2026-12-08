-- A change to one of the user's recipes (#875, ADR 0212): Bite proposes it on a card the user
-- applies and undoes, a connected assistant makes it at once; both whole, of the user's own
-- recipes in use, named apart from their others, and meals logged before keep their values.
begin;
create extension if not exists pgtap with schema extensions;

select plan(19);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com');
insert into public.ai_consents (user_id, consent_version)
select id, (select version from public.current_agreement('ai_consent')) from auth.users
where id not in (select user_id from public.ai_consents);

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
-- The recipe `key` names, changed to `name`, servings and one ingredient of oats.
create function pg_temp.change(key text, name text, servings int, grams int) returns jsonb
language sql as $$
  select jsonb_build_object('id', pg_temp.id(key), 'name', name, 'servings', servings,
    'servingUnit', 'bowl', 'ingredients', jsonb_build_array(
      jsonb_build_object('foodId', 'C133000', 'grams', grams)));
$$;
create function pg_temp.recipe(key text) returns jsonb language sql as $$
  select jsonb_build_object('name', r.name, 'servings', r.servings, 'grams',
    (select sum(i.grams) from public.recipe_ingredients i where i.recipe_id = r.id))
  from public.recipes r where r.id = pg_temp.id(key);
$$;
grant execute on all functions in schema pg_temp to public;

insert into public.coach_threads (user_id) values ('00000000-0000-0000-0000-00000000000a');
insert into ids select 'thread', max(id) from public.coach_threads;

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b');
insert into ids select 'theirs', public.save_recipe(null, 'Their bowl', 1::smallint, 'bowl',
  '[{"food_id": "C133000", "grams": 80}]');

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
insert into ids select 'bowl', public.save_recipe(null, 'Oat bowl', 2::smallint, 'bowl',
  '[{"food_id": "C133000", "grams": 100}, {"food_id": "F110100", "grams": 150}]');
insert into ids select 'other', public.save_recipe(null, 'Porridge', 1::smallint, 'bowl',
  '[{"food_id": "C133000", "grams": 60}]');
insert into public.meal_entries (day, meal, recipe_id, grams)
  values (current_date, 'breakfast', pg_temp.id('bowl'), 125);
insert into ids select 'meal', max(id) from public.meal_entries;
insert into ids select 'kcal', (kcal * 10)::bigint from public.meal_entries where id = pg_temp.id('meal');

-- Bite: proposed, applied, undone.
insert into ids select 'proposal', public.propose_coach_change(
  pg_temp.id('thread'), 'recipe_change', pg_temp.change('bowl', 'Oat bowl', 3, 240), current_date);
select is(pg_temp.recipe('bowl'), '{"name": "Oat bowl", "servings": 2, "grams": 250}'::jsonb,
  'Proposing a change to a recipe changes nothing');
select is(
  public.decide_coach_proposal(pg_temp.id('proposal'), 'apply', current_date),
  'applied'::public.coach_proposal_status,
  'The change is applied'
);
select is(pg_temp.recipe('bowl'), '{"name": "Oat bowl", "servings": 3, "grams": 240}'::jsonb,
  'with the servings and ingredients it names');
select is(
  (select (kcal * 10)::bigint from public.meal_entries where id = pg_temp.id('meal')),
  pg_temp.id('kcal'),
  'A meal logged with it before keeps its values'
);
select is(
  public.decide_coach_proposal(pg_temp.id('proposal'), 'undo', current_date),
  'undone'::public.coach_proposal_status,
  'The change is undone'
);
select is(pg_temp.recipe('bowl'), '{"name": "Oat bowl", "servings": 2, "grams": 250}'::jsonb,
  'to the recipe as it was');

-- What a change may not be.
select throws_ok(
  $$ select public.propose_coach_change(pg_temp.id('thread'), 'recipe_change',
       pg_temp.change('theirs', 'Mine now', 1, 80), current_date) $$,
  'P0002', null,
  'Another user''s recipe is not found'
);
select throws_ok(
  $$ select public.propose_coach_change(pg_temp.id('thread'), 'recipe_change',
       pg_temp.change('bowl', 'porridge', 2, 100), current_date) $$,
  'BB068', null,
  'A recipe is not renamed to another one''s name'
);
select lives_ok(
  $$ select public.propose_coach_change(pg_temp.id('thread'), 'recipe_change',
       pg_temp.change('bowl', 'OAT BOWL', 2, 100), current_date) $$,
  'but keeps its own in other letters'
);
select throws_ok(
  $$ select public.propose_coach_change(pg_temp.id('thread'), 'recipe_change',
       pg_temp.change('bowl', 'Oat bowl', 2, 100) - 'id', current_date) $$,
  '22023', null,
  'A change names the recipe by its id'
);
select throws_ok(
  $$ select public.propose_coach_change(pg_temp.id('thread'), 'recipe_change',
       pg_temp.change('bowl', 'Oat bowl', 2, 100) - 'ingredients', current_date) $$,
  '22023', null,
  'and the whole recipe'
);

-- A connected assistant, at once.
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a', 'assistant');
select lives_ok(
  $$ select public.apply_assistant_change('recipe_change',
       pg_temp.change('bowl', 'Big oat bowl', 1, 120), current_date) $$,
  'An assistant changes a recipe'
);
select is(pg_temp.recipe('bowl'), '{"name": "Big oat bowl", "servings": 1, "grams": 120}'::jsonb,
  'at once');
select throws_ok(
  $$ select public.apply_assistant_change('recipe_change',
       pg_temp.change('theirs', 'Mine now', 1, 80), current_date) $$,
  'P0002', null,
  'but not another user''s'
);
reset role;
update public.recipes set archived_at = now() where id = pg_temp.id('other');
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a', 'assistant');
select throws_ok(
  $$ select public.apply_assistant_change('recipe_change',
       pg_temp.change('other', 'Porridge', 1, 60), current_date) $$,
  'P0002', null,
  'nor a deleted one'
);
-- A food the user deleted since stays in the recipe, as in the app: a change that keeps it is made,
-- and one undone puts it back.
reset role;
insert into public.custom_foods (user_id, name, kcal, protein_g, carbs_g, fat_g)
  values ('00000000-0000-0000-0000-00000000000a', 'My bar', 400, 10, 50, 15);
insert into ids select 'bar', max(id) from public.custom_foods;
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
insert into ids select 'bar bowl', public.save_recipe(null, 'Bar bowl', 1::smallint, 'bowl',
  jsonb_build_array(jsonb_build_object('custom_food_id', pg_temp.id('bar'), 'grams', 60)));
insert into ids select 'rename', public.propose_coach_change(pg_temp.id('thread'), 'recipe_change',
  jsonb_build_object('id', pg_temp.id('bar bowl'), 'name', 'Bar bowl', 'servings', 2,
    'servingUnit', 'bowl', 'ingredients', jsonb_build_array(
      jsonb_build_object('foodId', 'C133000', 'grams', 50))), current_date);
select public.decide_coach_proposal(pg_temp.id('rename'), 'apply', current_date);
reset role;
update public.custom_foods set archived_at = now() where id = pg_temp.id('bar');
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
select is(
  public.decide_coach_proposal(pg_temp.id('rename'), 'undo', current_date),
  'undone'::public.coach_proposal_status,
  'A change is undone though a food it took out was deleted since'
);
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a', 'assistant');
select lives_ok(
  $$ select public.apply_assistant_change('recipe_change', jsonb_build_object(
       'id', pg_temp.id('bar bowl'), 'name', 'Bar bowl 2', 'servings', 1, 'servingUnit', 'bowl',
       'ingredients', jsonb_build_array(
         jsonb_build_object('customFoodId', pg_temp.id('bar'), 'grams', 60))), current_date) $$,
  'A recipe keeping a deleted food is renamed'
);
select throws_ok(
  $$ select public.apply_assistant_change('recipe_change', jsonb_build_object(
       'id', pg_temp.id('bowl'), 'name', 'Big oat bowl', 'servings', 1, 'servingUnit', 'bowl',
       'ingredients', jsonb_build_array(
         jsonb_build_object('customFoodId', pg_temp.id('bar'), 'grams', 60))), current_date) $$,
  'BB070', null,
  'but a deleted food is not put in another'
);
select throws_ok(
  $$ delete from public.recipes where id = pg_temp.id('bowl') $$,
  '42501', null,
  'An assistant deletes no recipe'
);

select * from finish();
rollback;

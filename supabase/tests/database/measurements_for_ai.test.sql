-- Body measurements for Bite and a connected assistant (ADR 0223): Bite proposes today's, applied
-- and undone to what the day had; an assistant reads and logs the user's own, marked as its; both
-- read body fat on each day, entered or estimated, without the sex and height it comes from.
begin;
create extension if not exists pgtap with schema extensions;

select plan(29);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com');
insert into public.ai_consents (user_id, consent_version)
select id, (select version from public.current_agreement('ai_consent')) from auth.users
where id not in (select user_id from public.ai_consents);
insert into public.profiles (user_id, sex, birth_year, height_cm, weight_unit, height_unit,
  activity_level, experience, training_setup, training_days, session_minutes,
  onboarding_completed_at)
values
  ('00000000-0000-0000-0000-00000000000a', 'male', extract(year from current_date) - 30,
    180, 'kg', 'cm', 'moderate', 'beginner', 'gym', '{1,3,5}', 60, now()),
  ('00000000-0000-0000-0000-00000000000b', 'unspecified', extract(year from current_date) - 30,
    170, 'kg', 'cm', 'moderate', 'beginner', 'gym', '{1,3,5}', 60, now());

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
create function pg_temp.propose(change jsonb) returns bigint language sql as $$
  select public.propose_coach_change(pg_temp.id('thread'), 'measurements', change, current_date);
$$;
create function pg_temp.decide(proposal bigint, decision public.coach_proposal_decision)
returns public.coach_proposal_status language sql as $$
  select public.decide_coach_proposal(proposal, decision, current_date);
$$;
create function pg_temp.today_values() returns jsonb language sql as $$
  select coalesce(jsonb_object_agg(kind, value order by kind), '{}') from public.body_measurements
  where user_id = '00000000-0000-0000-0000-00000000000a' and measured_on = current_date;
$$;
grant execute on all functions in schema pg_temp to public;

insert into public.coach_threads (user_id) values ('00000000-0000-0000-0000-00000000000a');
insert into ids select 'thread', max(id) from public.coach_threads;

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');
insert into public.body_measurements (kind, measured_on, value)
values ('waist', current_date - 14, 86), ('neck', current_date - 14, 38),
  ('waist', current_date, 83);

-- Bite's card: today's values, applied, undone to what the day had.
insert into ids select 'card', pg_temp.propose('{"values": {"waist": 82, "upper_arm": 37}}');
select is(pg_temp.today_values(), '{"waist": 83}'::jsonb, 'Proposing logs nothing');
select is(pg_temp.decide(pg_temp.id('card'), 'apply'), 'applied'::public.coach_proposal_status,
  'The measurements are applied');
select is(pg_temp.today_values(), '{"upper_arm": 37, "waist": 82}'::jsonb,
  'today, the waist logged that day replaced');
select is(pg_temp.decide(pg_temp.id('card'), 'undo'), 'undone'::public.coach_proposal_status,
  'and undone');
select is(pg_temp.today_values(), '{"waist": 83}'::jsonb,
  'to what the day had: the waist back, the arm gone');

insert into ids select 'late', pg_temp.propose('{"values": {"waist": 81}}');
select throws_ok(
  $$ select public.decide_coach_proposal(pg_temp.id('late'), 'apply', current_date + 1) $$,
  'BB036',
  null,
  'Applied on a later day, they are out of date, as the card says today'
);
insert into ids select 'changed', pg_temp.propose('{"values": {"waist": 81}}');
update public.body_measurements set value = 84 where kind = 'waist' and measured_on = current_date;
select throws_ok(
  $$ select pg_temp.decide(pg_temp.id('changed'), 'apply') $$,
  'BB035',
  null,
  'Nor once the day changed since'
);
select throws_ok(
  $$ select pg_temp.propose('{"values": {"ankle": 22}}') $$,
  '22023',
  null,
  'A kind the table does not know is refused'
);
select throws_ok(
  $$ select pg_temp.propose('{"values": {"waist": "slim"}}') $$,
  '22023',
  null,
  'A value is a number'
);
select throws_ok(
  $$ select pg_temp.propose('{"values": {}}') $$,
  '22023',
  null,
  'And there is at least one'
);
select throws_ok(
  $$ select pg_temp.propose('{"values": {"waist": 400}}') $$,
  '23514',
  null,
  'The table keeps its ranges'
);

-- Body fat, entered or estimated, and as a card would make it.
select results_eq(
  $$ select day, value, estimated from public.body_fat_days(current_date - 30, current_date) $$,
  $$ values (current_date - 14, 16.9, true), (current_date, 15.3, true) $$,
  'Body fat is estimated on the days the girths were measured, from the latest of each'
);
insert into public.body_measurements (kind, measured_on, value)
  values ('body_fat', current_date - 14, 18.9);
select results_eq(
  $$ select value, estimated from public.body_fat_days(current_date - 14, current_date - 14) $$,
  $$ values (18.9, false) $$,
  'An entered value wins'
);
select results_eq(
  $$ select value, estimated from public.body_fat_preview(current_date, '{"waist": 82.5}') $$,
  $$ values (14.1, true) $$,
  'A card reads it as if its values were logged'
);

-- An assistant: reads them, logs them as its own, never the sex or height.
select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a', 'assistant');
select is(
  (select count(*)::int from public.body_measurements), 4,
  'An assistant reads the user''s measurements'
);
select lives_ok(
  $$ insert into public.body_measurements (kind, measured_on, value)
     values ('chest', current_date, 101), ('waist', current_date, 82)
     on conflict (user_id, kind, measured_on) do update
       set kind = excluded.kind, measured_on = excluded.measured_on, value = excluded.value $$,
  'and logs them, replacing the day''s'
);
select is(
  (select count(*)::int from public.body_measurements
   where measured_on = current_date and assistant_client_id = '11111111-1111-1111-1111-111111111111'),
  2,
  'marked as its own'
);
select throws_ok(
  $$ delete from public.body_measurements $$,
  '42501',
  null,
  'Deleting stays the app''s'
);
select throws_ok(
  $$ select sex from public.profiles $$,
  '42501',
  null,
  'It reads no sex'
);
select results_eq(
  $$ select value, estimated from public.body_fat_days(current_date, current_date) $$,
  $$ values (13.7, true) $$,
  'but the body fat estimated from it'
);
select throws_ok(
  $$ select * from public.body_fat_preview(current_date, '{"waist": 90, "neck": 38}') $$,
  '42501',
  null,
  'nor, unseen, of lengths made up, which would tell the sex and height'
);
select throws_ok(
  $$ select * from public.body_fat_on_days(current_date, current_date, '{"waist": 90}') $$,
  '42501',
  null,
  'by any way'
);

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b', 'assistant');
select is_empty($$ select * from public.body_measurements $$,
  'Another user''s assistant reads none of them');

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000b');
insert into public.body_measurements (kind, measured_on, value)
  values ('waist', current_date, 80), ('neck', current_date, 36), ('hips', current_date, 95);
select is_empty($$ select * from public.body_fat_days(current_date - 1, current_date) $$,
  'Without the sex, no estimate');

-- The formula, as the app showed it before (ADR 0222).
reset role;
select is(public.navy_body_fat('male', 180, 82.5, 38, null), 14.1, 'A man''s from waist and neck');
select is(public.navy_body_fat('female', 165, 72, 32, 98), 27.4, 'A woman''s with her hips');
select is(public.navy_body_fat('female', 165, 72, 32, null), null, 'not without them');
select is(public.navy_body_fat('male', 180, 38, 40, null), null,
  'None for a neck as wide as the waist');
select is(public.navy_body_fat('male', 180, 45, 44, null), null, 'None outside 2 to 75 %');

select * from finish();
rollback;

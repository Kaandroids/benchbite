-- Reports of Bite's answers (#944, ADR 0231): a user reports only Bite's answers in their own chats,
-- once each, and cannot read, change or delete a report; it goes with its chat and its user.
begin;
create extension if not exists pgtap with schema extensions;

select plan(16);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com');
-- They have consented to the AI features, which a chat needs (ADR 0143).
insert into public.ai_consents (user_id, consent_version)
select id, (select version from public.current_agreement('ai_consent')) from auth.users
where id not in (select user_id from public.ai_consents);

create function pg_temp.sign_in(user_id uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
    set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated')::text, true);
$$;
-- Its helpers are called as the signed-in user, while new functions are closed to clients
-- (#529, ADR 0126): only they are opened, and go with the test's session.
grant execute on all functions in schema pg_temp to public;

-- The chat function writes a chat of A's and one of B's, each a question and Bite's answer.
set local role service_role;
insert into public.coach_threads (id, user_id) overriding system value values
  (1, '00000000-0000-0000-0000-00000000000a'),
  (2, '00000000-0000-0000-0000-00000000000b');
insert into public.coach_messages (id, thread_id, role, content) overriding system value values
  (11, 1, 'user', '[{"type": "text", "text": "Enough protein today?"}]'),
  (12, 1, 'bite', '[{"type": "text", "text": "Yes, 140 g."}]'),
  (13, 1, 'bite', '[{"type": "text", "text": "And water too."}]'),
  (21, 2, 'user', '[{"type": "text", "text": "How long should I rest?"}]'),
  (22, 2, 'bite', '[{"type": "text", "text": "Two minutes."}]');
reset role;

select pg_temp.sign_in('00000000-0000-0000-0000-00000000000a');

select lives_ok(
  $$ insert into public.coach_answer_reports (message_id, reason, note)
     values (12, 'wrong', 'It was 120 g.') $$,
  'A user reports an answer of Bite''s in their own chat'
);
select lives_ok(
  $$ insert into public.coach_answer_reports (message_id, reason) values (13, 'harmful') $$,
  'with no note'
);
select throws_ok(
  $$ insert into public.coach_answer_reports (message_id, reason) values (12, 'offensive') $$,
  '23505', null,
  'An answer is reported once'
);
select throws_ok(
  $$ insert into public.coach_answer_reports (message_id, reason) values (11, 'other') $$,
  '42501', null,
  'Only Bite''s answers are reported, not the user''s own messages'
);
select throws_ok(
  $$ insert into public.coach_answer_reports (message_id, reason) values (22, 'harmful') $$,
  '42501', null,
  'nor answers in another user''s chat'
);
select throws_ok(
  $$ insert into public.coach_answer_reports (user_id, message_id, reason)
     values ('00000000-0000-0000-0000-00000000000b', 22, 'harmful') $$,
  '42501', null,
  'nor in another user''s name'
);
select throws_ok(
  $$ insert into public.coach_answer_reports (message_id, reason, note)
     values (13, 'other', repeat('a', 1001)) $$,
  '23514', null,
  'A note is at most 1,000 characters'
);
select throws_ok(
  $$ insert into public.coach_answer_reports (message_id, reason, note) values (13, 'other', '  ') $$,
  '23514', null,
  'and not blank'
);
select throws_ok(
  $$ select * from public.coach_answer_reports $$,
  '42501', null,
  'Users do not read reports, not even their own'
);
select throws_ok(
  $$ update public.coach_answer_reports set reason = 'other' $$,
  '42501', null,
  'nor change them'
);
select throws_ok(
  $$ delete from public.coach_answer_reports $$,
  '42501', null,
  'nor delete them'
);

reset role;
select set_config('request.jwt.claims', null, true);

select is(
  (select array_agg(user_id::text || ' ' || message_id || ' ' || reason || ' ' || coalesce(note, '-')
     order by message_id) from public.coach_answer_reports),
  array[
    '00000000-0000-0000-0000-00000000000a 12 wrong It was 120 g.',
    '00000000-0000-0000-0000-00000000000a 13 harmful -'
  ],
  'Each report keeps its user, answer, reason and note'
);

select ok(
  not has_table_privilege('anon', 'public.coach_answer_reports', 'insert')
    and not has_table_privilege('anon', 'public.coach_answer_reports', 'select'),
  'Anon has no access to reports'
);

select ok(
  (public.export_user_data('00000000-0000-0000-0000-00000000000a') -> 'data' -> 'coach_answer_reports')
    @> '[{"message_id": 12, "reason": "wrong"}]',
  'A user''s reports are in their export'
);

-- Deleting the chat takes its reports; deleting the user, theirs.
delete from public.coach_messages where id = 13;
select is(
  (select array_agg(message_id) from public.coach_answer_reports),
  array[12::bigint],
  'A report goes with its answer and chat'
);

delete from auth.users where id = '00000000-0000-0000-0000-00000000000a';
select is_empty(
  $$ select 1 from public.coach_answer_reports $$,
  'and with its user'
);

select * from finish();
rollback;

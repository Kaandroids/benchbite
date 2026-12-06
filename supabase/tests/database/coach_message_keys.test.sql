-- A message of the user's keeps the app's name for it, once per thread (#829).
begin;
create extension if not exists pgtap with schema extensions;

select plan(5);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'a@example.com');
-- They have consented to the AI features, which a chat needs (ADR 0143).
insert into public.ai_consents (user_id, consent_version)
select id, (select version from public.current_agreement('ai_consent')) from auth.users
where id not in (select user_id from public.ai_consents);
insert into public.coach_threads (id, user_id) overriding system value
  values (1, '00000000-0000-0000-0000-00000000000a'), (2, '00000000-0000-0000-0000-00000000000a');

select lives_ok(
  $$ insert into public.coach_messages (thread_id, role, content, message_key)
     values (1, 'user', '[{"type": "text", "text": "Hi"}]', '6f0c2a52-6a4e-4b9e-9a51-0c6d1d1c5e01') $$,
  'A message keeps its name'
);
select throws_ok(
  $$ insert into public.coach_messages (thread_id, role, content, message_key)
     values (1, 'user', '[{"type": "text", "text": "Hi"}]', '6f0c2a52-6a4e-4b9e-9a51-0c6d1d1c5e01') $$,
  '23505', null,
  'A thread holds a message by its name once'
);
select lives_ok(
  $$ insert into public.coach_messages (thread_id, role, content, message_key)
     values (2, 'user', '[{"type": "text", "text": "Hi"}]', '6f0c2a52-6a4e-4b9e-9a51-0c6d1d1c5e01') $$,
  'Another thread may hold the same name'
);
select lives_ok(
  $$ insert into public.coach_messages (thread_id, role, content)
     values (1, 'user', '[{"type": "text", "text": "Hi"}]'), (1, 'user', '[{"type": "text", "text": "Hi"}]') $$,
  'Messages without a name are as many as are sent'
);
select throws_ok(
  $$ insert into public.coach_messages (thread_id, role, content, expression, message_key)
     values (1, 'bite', '[{"type": "text", "text": "Hey"}]', 'neutral', '0b7e4b8e-3c1f-4f53-9d8b-2a1f5d6c7e02') $$,
  '23514', null,
  'Bite''s messages have no name of the app''s'
);

select * from finish();
rollback;

-- The app's own name for a message to Bite (#829, ADR 0198), kept when it is sent again: coach-chat
-- answers a message sent again whose answer it kept with that answer, without asking the model.

-- Null for Bite's messages, and for those of builds that send none.
alter table public.coach_messages
  add column message_key uuid,
  add constraint coach_messages_message_key_check check (role = 'user' or message_key is null),
  add constraint coach_messages_message_key_unique unique (thread_id, message_key);

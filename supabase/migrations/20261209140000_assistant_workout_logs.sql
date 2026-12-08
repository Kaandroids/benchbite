-- A connected assistant corrects the sets of a workout the user logged (#848, ADR 0210), as the
-- app's history does: edit_workout_log() checks the sets, keeps their times and supersets, and
-- marks the log as the assistant's (mark_assistant_change). It cannot log a workout of its own
-- (log_workout()), nor delete one.
grant execute on function public.edit_workout_log(bigint, jsonb) to assistant;

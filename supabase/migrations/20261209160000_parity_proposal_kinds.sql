-- Bite proposes what a connected assistant can change (ADR 0211): logging the weight, a new
-- workout, and archiving one, each a kind of proposal of its own. Added in a migration of its own,
-- as a new value of an enum cannot be used in the transaction that adds it.
alter type public.coach_proposal_kind add value 'weight';
alter type public.coach_proposal_kind add value 'new_workout';
alter type public.coach_proposal_kind add value 'workout_archive';

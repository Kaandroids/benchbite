-- Body measurements Bite proposes to log (#917, ADR 0223). Added on its own, as a new value of an
-- enum is used only once committed.
alter type public.coach_proposal_kind add value 'measurements';

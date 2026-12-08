-- A change to one of the user's recipes (#875, ADR 0212), which Bite proposes and a connected
-- assistant makes. Added on its own, as a new value of an enum is used only once committed.
alter type public.coach_proposal_kind add value 'recipe_change';

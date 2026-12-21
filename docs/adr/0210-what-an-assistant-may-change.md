# 0210. What an assistant may change

- **Status:** Accepted, amended by ADR-0211, ADR-0232
- **Date:** 2026-12-08

## Context

ADR 0205 let a connected assistant read, and log meals, weight and workout sets, and nothing more:
no deleting, no change to the plan, workouts or targets. Trying the connector in Claude, the
maintainer chose otherwise: talking to an assistant the user already uses, they should be able to
keep their plan and their eating up to date there. A workout itself, its start, sets and finish,
stays the app's, where the user trains with the phone or the watch.

## Decision

- **An assistant may change:**
  - meals: add, correct and delete entries, a meal it estimated itself from a photo or a
    description included, with its own values, without Bite's AI and its budget;
  - weight: log it;
  - workouts: create one; add and remove exercises; change sets, rep targets, rest, the sets' own
    targets, weekdays and name; archive one. As in the app's editor, a new number of sets keeps
    the sets' own targets for as many sets (ADR 0138), and an exercise put in without a rest rests
    as in the editor: none for a distance; 90 seconds when added or put in a distance's place;
    else the rest of the one it replaces; in a superset, the superset's. Bite's proposals follow
    the same rule, in `edited_workout_exercises()`;
  - targets: the calories and macros, not under the user's calorie floor, as Bite's (ADR 0053):
    the app lets the user go under it with a warning, which an assistant would not show.
- **It may not:** change the user's subscription, start or finish a workout or log the sets of one
  in progress, correct a workout done, or delete a workout. A workout done stays the app's, as
  Bite cannot change one either: what an assistant may change follows what Bite may (decided on
  2026-12-08, after #877). The plan's limits, free or premium, hold as in the app.
- **A change applies at once.** The assistant asks the user before it calls a tool that changes
  anything, as Claude and ChatGPT do for a tool that is not read-only, so there is no proposal to
  accept in the app, as Bite's (ADR 0058).
- **A row keeps which assistant last added or changed it,** in `assistant_client_id`: the
  `client_id` of its token, written by a trigger on meals, weight, workouts and own targets. Only a
  change to what the row says moves it: a change from the app clears it, while the database's own
  updates, as a workout held when premium ends, leave it. A workout log keeps no mark, as an
  assistant does not correct a workout done (dropped after #877). The app does not show it yet:
  #849 became the list of connected assistants (ADR 0212), and a label is a feature of its own.
- **The role `assistant` gets each change by itself** (#848), as its reads (ADR 0208): through the
  functions the app uses where they hold the rules, granted and tested one by one. Where the tool
  allows less than the app's function, an assistant-only function holds the rules in the database,
  as `change_workout()` and `save_own_targets_within_floor()` do, not the Edge Function alone.
- **The consent page says it:** what the assistant can see and change, and that it cannot start,
  finish or correct a workout, delete one, or change the subscription.

## Alternatives considered

- **Proposals the user applies in the app, as Bite's:** safe, but the user leaves the assistant for
  every change, which is what connecting it was to spare.
- **Logging sets from the assistant:** a workout in progress is timed, follows the watch and keeps
  heart rate; from a chat it would be a list of numbers after the fact.
- **Correcting a workout done:** built in #877, then left out by the maintainer, as Bite cannot do
  it: a workout done is corrected in the app's history, which keeps each set's time for its heart
  rate (ADR 0209).
- **Deleting workouts:** a workout's logs and records hang on it; archiving can be undone.

## Consequences

- An assistant's mistake changes the user's data at once; the user sees the change in the app,
  and the mark keeps which assistant made it.
- Each new change needs its grants and tests, and a policy for writing that names the role.
- The consent page asks for more than before; users connected before see the new copy only when
  they connect again.

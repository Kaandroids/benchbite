# 0211. Bite and an assistant do the same

- **Status:** Accepted
- **Date:** 2026-12-08

## Context

Bite (ADR 0052) and a connected assistant (ADR 0205, ADR 0210) grew apart. Bite proposed
alternatives, recipes and favourites, which the assistant could not change; the assistant logged the
weight, created, renamed, rescheduled and archived workouts, and changed an exercise's sets, range,
rest and own set targets, which Bite could not propose. Neither read a workout's heart rate, which the
app shows (ADR 0209). A user should not have to pick the AI by what it happens to be able to do.

## Decision

- **Bite and an assistant can do the same,** decided by the maintainer on 2026-12-08. Bite proposes
  each change as a card the user applies (ADR 0058); an assistant applies it at once, after asking in
  the chat (ADR 0210). Only Bite's notebook (ADR 0071) stays Bite's. What neither may do stays as
  ADR 0210 says: start or finish a workout, log or correct its sets, delete a workout, or change the
  subscription.
- **Bite proposes three new kinds:** the weight of today (`weight`, through `log_weight()`), a new
  workout (`new_workout`, through `save_workout()`, undone by `delete_workout()`), and archiving one
  (`workout_archive`, through `set_workout_active()`). `propose_workout_change` takes all that
  `change_workout()` takes: a workout's name, weekdays, and the sets, range, rest and own set
  targets of an exercise it keeps.
- **One rule, one place.** `changed_workout()` computes a changed workout for `change_workout()` and
  Bite's `propose_coach_workouts()` alike. `checked_coach_change()` holds the checks that
  `propose_coach_change()` made; `apply_assistant_change()`, granted to the role `assistant` only,
  uses them to add and switch alternatives, save a recipe and change the favourites at once.
- **An exercise put in without a rest** gets the app editor's rest by its exercise's kind, none for a
  distance and 90 seconds otherwise, in the connector's `create_workout` and Bite's
  `propose_new_workout` too (`withDefaultRests()`).
- **A workout's heart rate is read only,** by both, through one shared tool,
  `get_workout_heart_rate`: its average, highest and zones, by `max_heart_rate()` as the app's chart
  (ADR 0209). The zones' arithmetic moves to `_shared/heart_rate.ts`, which the app imports.
  `max_heart_rate()` runs as definer, as the assistant may not read the profile (ADR 0208): it reads
  only the caller's rows and gives an assistant only the highest heart rate a workout measured,
  whatever the estimate from the age, `208 − 0.7 × age`, which would give the age away (decided on
  2026-12-08). Its zones may then differ from the app's, where the estimate is higher. Until a
  workout measured one, the assistant gets the average and highest of each workout, without zones.
- **Older builds see no card they cannot show** (ADR 0157): the app lists the newer cards it shows in
  each message (`cards`), and Bite is offered their tools, and the wider `propose_workout_change`,
  only then. A build without the list gets the tools it had.

## Alternatives considered

- **Keeping each AI to what it has:** the user would learn two lists, and the assistant would keep
  doing what Bite only proposes, or the other way around.
- **Bite applying changes at once, as the assistant does:** the user picked cards for Bite, which
  answers by itself, and asks the assistant in the chat before each change.
- **Granting the assistant the app's functions one by one** (`add_workout_alternative()`,
  `save_recipe()`, the favourites table): each would hold only part of the rules Bite's proposals
  check, as names of alternatives and foods the user can log, which would then live in the Edge
  Function as well.
- **Bumping the lowest supported version** instead of `cards`: it would cut off builds in use for
  cards they would otherwise simply not get.

## Consequences

- A new capability for one of them is planned for the other in the same piece of work.
- `propose_coach_change()` and `apply_assistant_change()` share their checks, so a rule changed for
  one holds for the other.
- Bite's history keeps the new cards; a build before them leaves out what it does not know.
- Changing a recipe the user has, and reading the heart rate of other apps' workouts, are left for
  later; neither Bite nor an assistant does them yet.

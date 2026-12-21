# 0232. Keep the user's own calories at or above the floor

- **Status:** Accepted
- **Date:** 2026-12-21

## Context

The targets the app works out never go under `calorie_floor()`: 1200 kcal a day for women,
1500 for men and 1350 without a sex (ADR 0052). Bite's proposals and the assistants' `set_targets`
keep to it too (ADR 0053, ADR 0210). The user's own targets did not: the table allowed 800 kcal
(ADR 0039), and the goals editor only warned under the floor and saved all the same.

App Review guideline 1.4.1 covers apps that could cause physical harm, and a calorie tracker that
saves 800 kcal a day as a goal may be read as one that supports an extreme diet. The maintainer
decided on 2026-12-21 that own calories under the user's floor are refused.

## Decision

- **The database refuses them.** A trigger on `own_nutrition_targets` raises `BB037`, the code Bite
  and the assistants already give for a target under the floor, when calories under the floor of
  the row's user are inserted or written by an update. It holds every way in: the app's
  `save_own_nutrition_targets()`, Bite's proposals and the assistants, which call it too, and the
  column grants the table keeps. `check_coach_targets()` stays, so Bite and the assistants still
  refuse before they take the user's lock.
- **The editor keeps Save off.** Under the floor the calories field is marked in the danger colour,
  a danger note says "The least for you is {floor} kcal a day. Raise the calories to save." in
  place of the warning, and the limits line names the floor as the least calories. The floor comes
  from the profile's `calorie_floor`, as before; without one, the database decides.
- **Older builds stay compatible (ADR 0157).** They still let the user save between 800 kcal and
  the floor; the call now fails with `BB037`, which they show as the goals' save error, as they
  show any error of the call. Nothing they call is removed or changes shape.
- **Own targets set under the floor before are kept.** The trigger looks only at calories being
  written: taking them out of use and putting them back in use still work, and a new sex in the
  profile, whose floor may be higher, is saved. They keep counting until the user saves
  new ones, which then have to be at the floor or above. Bite already calls them too low and
  coaches toward the floor (ADR 0053), so its prompt is unchanged.
- **Undoing Bite's change keeps to the floor too.** A proposal that raised own targets from under
  the floor cannot be undone to them; the undo fails with `BB037`, which the card already shows as
  being under the least we recommend, in older builds too.

## Alternatives considered

- **A new check constraint with the floor.** A check cannot read the profile, and a `not valid`
  constraint is checked again on every update of the row, so taking old targets out of use would
  fail. A trigger on the calories written avoids both.
- **The check only in `save_own_nutrition_targets()`.** The table's column grants let a client
  write it directly, which would pass by the floor.
- **Raising the old rows to the floor.** It would change targets the user chose without them
  saving anything, and a pregnancy or a doctor's plan may be why. Refusing new ones meets the
  decision; the user meets the floor the next time they save.
- **A new error code.** `BB037` already means a target under the floor, and Bite's and the
  assistants' tools already explain it.

## Consequences

- No new own targets under the floor, whichever client writes them.
- A user who set targets under the floor before keeps them until they save, and an undo or a save
  of them unchanged is refused. Users of older builds see the general save error, not the reason;
  the current editor says it before they save.
- A user under medical care who eats less can no longer record that as their goal in the app.
- ADR 0053's own targets down to 800 kcal and ADR 0210's "the app lets the user go under it with a
  warning" no longer hold.

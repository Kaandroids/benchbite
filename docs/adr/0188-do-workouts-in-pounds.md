# 0188. Do workouts in pounds

- **Status:** Accepted
- **Date:** 2026-12-01

## Context

The onboarding asks for a unit of weight and of height, the device's by default (ADR 0007), but only
the body weight follows the unit of weight: sets, records, targets, the plan, the watch and Bite are
in kilograms throughout, and nothing changes the units afterwards. People who load plates and
dumbbells in pounds, as in the United States, would read and type every weight converted.

Set weights are stored in kilograms with two decimals (`numeric(5,2)`); targets go up and down by a
step per kind of equipment (ADR 0138; this amends it for pounds), which the app and the database
share (`weightStepOf()`, `weight_step()`, #546).

## Decision

- **One unit of weight for everything:** the profile's `weight_unit` is the unit of the body's
  weight and of every weight in workouts. The settings offer one choice of four, kg · cm,
  kg · ft, in, lb · cm and lb · ft, in, which sets both units at once (the approved mock-up).
- **Kilograms stay what is stored:** only showing and typing a weight convert. 135 lb is kept as
  61.23 kg and reads back as 135, two decimals being enough for a tenth of a pound. Old builds,
  the rules and the data stay as they are; changing the unit changes no weight.
- **A user of pounds steps by 5 lb with every kind of equipment:** dumbbells, kettlebells, plates
  (2.5 lb a side) and machines. `weight_step(equipment, unit)` gives it in kilograms
  (2.26796185); a user of kilograms keeps 2 kg for dumbbells, 4 kg for kettlebells and 2.5 kg
  otherwise.
- **The app passes its unit to `set_targets(workout_id, unit)`;** `set_targets(workout_id)` stays
  in kilograms, as builds that show kilograms call it (ADR 0157). The profile's unit is not read
  there: a build that shows kilograms would step a user of pounds by 5 lb in kilograms.
- **A target adds the step to last time's weight,** as before: a user of pounds whose last weight
  was typed in kilograms goes up from its value in pounds, not to a round number of pounds.
- **Weights in pounds are shown with at most one decimal,** and typed by half pounds.
- **Bite speaks in the user's unit,** and the weights of a plan it makes round to the unit's steps.
- **The setting turns on last,** once every place that shows or takes a weight follows the unit
  (#794); until then a profile's unit of weight comes from the onboarding alone.

## Alternatives considered

- **Pounds for the body only, workouts in kilograms:** the least work, but a user of pounds would
  convert every set in their head.
- **A unit of its own for workouts:** more choice, but two units of weight on one screen, as the
  body's weight beside the plan's.
- **Storing each weight in the unit it was typed in:** no conversion on the way back, but every
  rule, record and sum would have to convert, in the database and the app.
- **Snapping targets to round numbers of the unit:** cleaner numbers after a change of unit, but
  a change to how kilograms step today, for a case that happens once.

## Consequences

- Every place that shows or takes a weight reads the profile's unit: entering sets, the session,
  history, records, the finished workout, the plan, the watch and Bite.
- `weight_step(equipment)` and `set_targets(workout_id)` stay for kilograms; the rule cases check
  both units.

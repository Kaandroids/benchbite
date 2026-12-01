# 0191. Give Bite every weight in the user's unit

- **Status:** Accepted
- **Date:** 2026-12-01

## Context

Bite was told the profile's unit of weight ("Units: pounds") but given every number in kilograms and centimetres: the body's weight, the goal, the weight lifted and the records. A model converting numbers itself gets them wrong now and then, and a user of pounds would read kilograms in Bite's figures that the app shows in pounds. ADR 0188 has workouts follow the profile's unit only once the settings' Units turn on, so until then, and in every build before it, workouts show kilograms whatever the profile says. A plan Bite makes or changes holds no weights: only sets, reps and times.

## Decision

- **The app sends the unit it shows workouts' weights in** with each message (`workoutUnit`, `kg` or `lb`, from `useWorkoutUnit()`). A request without it, from a build before pounds, is in kilograms, as those builds show (ADR 0157).
- **The body's weight and the goal are given in the profile's unit of weight, and the height in its unit of height** (centimetres, or feet and whole inches), as the app shows them.
- **A workout's weights are given in `workoutUnit`:** what was lifted in a day (`liftedKg` or `liftedLb`), and a record's weight, with the values of weight records (the heaviest, the one-rep max and the best set).
- **Each figure carries its unit,** in the text, or in the name of a tool's field. The snapshot names the units, and the rules tell Bite never to convert one.
- **The checks stay in kilograms:** a goal's marks are worked out from the stored values, and only the figures shown are converted.

## Alternatives considered

- **Numbers in kilograms, and a rule to convert them:** no change on the server, but conversions that go wrong, and are hard to test.
- **Workouts in the profile's unit:** one unit less to send, but Bite would speak pounds of sets that a build shows in kilograms, before the setting and in older builds.

## Consequences

- Bite's figures read as the app shows them, in either unit, also as they change with the setting.
- A tool's weight field changes its name with the unit, which only Bite reads.
- Nothing in the plan rounds to the unit's steps, as no plan holds a weight; set targets do so on the device and in `set_targets()` (ADR 0188).

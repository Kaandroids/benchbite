# 0234. Cite the healthy weight and water, and note the estimates

- **Status:** Accepted
- **Date:** 2026-12-21

## Context

ADR 0221 added "How we work it out" with a source for each figure the targets and zones rest on.
App Review (guideline 1.4.1) still found figures the app uses without a source: the lowest healthy
target weight, a body mass index of 18.5 (ADR 0053), the daily water goal, and the 7,700 kcal per
kilogram the pace is worked out with. The body fat estimate, the heart rate zones and the water goal
also showed no note that they are estimates, which only the sources screen and the onboarding's
pace step said.

## Decision

- **Two more entries on "How we work it out"**: "The lowest healthy weight", that a target weight
  under a body mass index of 18.5 counts as underweight, citing WHO (2000), _Obesity: preventing
  and managing the global epidemic_ (Technical Report Series 894); and "Daily water", a general
  guide of about 2 to 2.5 litres a day from drinks and food, more with training, citing EFSA (2010),
  _Scientific Opinion on Dietary Reference Values for water_.
- **The pace entry cites Hall (2008)**, _What is the required energy deficit per unit weight
  loss?_, for the 7,700 kcal per kilogram, beside Helms and Iraki.
- **"These are estimates, not medical advice."** shows above the "How we work these out" link
  under the body fat estimate (the body measurements and the body fat screen), under the heart rate
  zones and under the water goal in the settings, which now links to the sources too. The pace step
  shows the same text, from one shared string.
- **Body fat is called an estimate only when it is the app's own**: a value typed in or read from
  the health store is measured, so the card leaves the note out under it, while the link stays.
  The body fat screen keeps the note while it lists or charts any estimated day.
- **The figures come from the app's constants**: the body mass index from `MIN_HEALTHY_BMI`, and the
  water from `WATER_GUIDE_ML`, which a test keeps around the default water goal of 2 litres.

This amends ADR 0221.

## Alternatives considered

- **The NHLBI guidelines (1998) for the body mass index**, already cited for the calories: they use
  the same 18.5, but the WHO report is where the classification comes from.
- **Wishnofsky (1958) for 7,700 kcal per kilogram**: the rule's origin, but without a DOI; Hall
  (2008) explains the figure and where it falls short.
- **The note only on the sources screen**: App Review asked for it where the estimates are shown.

## Consequences

- The water entry's litres follow `WATER_GUIDE_ML`; a different default water goal outside it fails
  a test.
- The body fat estimate, the heart rate zones, the water goal and the pace step show the note; an
  estimate shown elsewhere later gets it too. The daily goals and the plan's targets link to the
  sources without it for now.

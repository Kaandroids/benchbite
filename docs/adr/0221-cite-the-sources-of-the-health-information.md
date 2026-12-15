# 0221. Cite the sources of the health information

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

App Review rejected 1.0.0 under guideline 1.4.1: the app recommends a calorie intake without
citing where the recommendation comes from, and apps with health information must link to their
sources where users find them easily. The targets (ADR 0009), the pace levels (ADR 0054)
and the heart rate zones (ADR 0209) all rest on published formulas and studies, but the app named
none of them.

## Decision

- A screen, "How we work it out" (`/sources`), lists each figure with what it is for and its
  source, which opens in the browser: Mifflin-St Jeor (1990) for the calories at rest, FAO/WHO/UNU
  (2004) for the activity factors, Helms et al. (2014) for the pace, NHLBI (1998) for the lowest
  calories, Jäger et al. (2017) for protein, the Institute of Medicine (2005) for fat and carbs,
  and Tanaka et al. (2001) for the highest heart rate. It ends with the note that this is not
  medical advice.
- A "How we work these out" link opens it under the targets of the plan in the onboarding, under
  the note of the daily goals and under the heart rate zones; a row in the settings' Help,
  "Sources of health information", opens it too.
- The citations stay as published, in English; the titles and what each figure is for are
  translated. They link to the DOI where there is one, so a moved publisher page still resolves.
- The screen is outside the routes' guards, as the account screens are, so the onboarding
  reaches it before it is finished. The mock-up was approved.

## Alternatives considered

- **A page on the website.** One place to keep, but a link out of the app is harder to find, and
  Apple asks for the citations in the app.
- **A source under each figure.** Closest to the numbers, but the plan and goals screens would
  fill with citations most users never open.

## Consequences

- A new formula or limit needs its source added to the screen in the same pull request.
- The screen's figures repeat those of `calculate_nutrition_targets()` and the shared limits; a
  change to one has to change the other.

# 0221. Cite the sources of the health information

- **Status:** Accepted, amended by ADR-0234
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
  (2004) for how activity raises energy needs, with the activity multipliers named as the levels
  commonly used with Mifflin-St Jeor, Helms et al. (2014) for the pace of losing and Iraki et al.
  (2019) for that of gaining, NHLBI (1998) for the lowest
  calories, Jäger et al. (2017) for protein, the Institute of Medicine (2005) for fat and carbs,
  and Tanaka et al. (2001) for the highest heart rate. It ends with the note that this is not
  medical advice.
- A "How we work these out" link opens it under the targets of the plan in the onboarding, under
  the note of the daily goals and under the heart rate zones; a row in the settings' Help,
  "Sources of health information", opens it too.
- The citations stay as published, in English; the titles and what each figure is for are
  translated. They link to the DOI where there is one, so a moved publisher page still resolves.
- The app's screen sits with the other screens of the finished onboarding; the onboarding has a
  copy of its own, `/onboarding/sources`, reached from the plan. An unguarded root route was tried
  first: the app opened on it when no guarded route matched. The mock-up was approved.

## Alternatives considered

- **A page on the website.** One place to keep, but a link out of the app is harder to find, and
  Apple asks for the citations in the app.
- **A source under each figure.** Closest to the numbers, but the plan and goals screens would
  fill with citations most users never open.

## Consequences

- A new formula or limit needs its source added to the screen in the same pull request.
- The activity factors and pace limits are filled in from `ACTIVITY_FACTORS` and `PACE_LEVELS`.
  The calorie floors (1,200, 1,500, 1,350), protein (1.8 g per kilogram, at most 40 % of the
  calories), fat (25 %) and 7,700 kcal per kilogram are text that has to follow
  `calorie_floor()` and `calculate_nutrition_targets()`: a migration redefining them changes the
  screen's text too.

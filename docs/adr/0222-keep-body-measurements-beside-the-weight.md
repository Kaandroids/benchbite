# 0222. Keep body measurements beside the weight

- **Status:** Accepted, amended by ADR-0223, ADR-0224
- **Date:** 2026-12-15

## Context

Progress tracked only the weight, and the height once in the profile. The weight alone hides much
of what training does: someone who builds muscle while losing fat can weigh the same for weeks
while the waist shrinks. Users asked to log their other body measurements too (#916).

## Decision

- **What:** waist, hips, chest, neck, upper arm, thigh and calf, one value each (no left and
  right), and body fat. Calf is hidden until chosen; the user turns each kind on or off, and the
  phone remembers the choice. A hidden kind keeps what was logged.
- **Data:** a table `body_measurements` keyed by user, kind and day, so a day holds one value of
  each kind and a later one that day replaces it. Lengths are kept in centimetres and body fat in
  percent, with one decimal; the app shows lengths in inches to those who give their height in
  feet. Plain rows of the user's own: the app reads, logs, corrects and deletes them directly,
  under Row Level Security. A day still to come is refused.
- **Health data**, as the weight: writes need the health data consent, its withdrawal deletes
  them, and the data export holds them. Deleting the account deletes them with the user.
- **Body fat** is entered, such as from a scale, or else estimated on the days the waist, neck
  or hips were measured, from the latest of each and the height: the U.S. Navy circumference
  method (Hodgdon and Beckett, 1984), in its metric form, with the hips for women. Without the
  sex there is no estimate. An estimate is worked out when read, never stored, in a module the
  functions share with the app, so that Bite and the connector (#917) give the same figure.
- **Sources:** the estimate is cited on "How we work it out" (ADR 0221), linked from the
  measurements and from body fat's history.
- **Where:** not in the onboarding. A small Measurements button at the top right of the weight
  card opens and closes them inside the card, and the phone remembers which; each kind opens its
  history, with a chart, and its entries to correct or delete. The mock-up was approved.

## Alternatives considered

- **A card of its own on Progress.** Easier to find, but most users only weigh themselves; the
  button keeps the tab as it is for them.
- **Storing the estimated body fat.** Charts would read it directly, but it would have to follow
  every correction of a waist, neck, hips or height, and of the sex.
- **Left and right sides.** Closer for those who track an imbalance, but it doubles the form for
  everyone else.
- **Asking the measurements in the onboarding.** One more step before the app, for something most
  people do not measure.

## Consequences

- Bite and the connector read and log them in #917; the health stores' body fat and waist follow
  in #918, beside the entered and estimated values.
- A new kind needs the enum, the translations and, if it is estimated from, the shared module.
- Progress photos are left for later.

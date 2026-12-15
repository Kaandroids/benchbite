# 0223. Body measurements for Bite and assistants

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

The app keeps body measurements beside the weight (ADR 0222). Bite and a connected assistant do
the same things (ADR 0211), so both should read them and log them, as they do the weight. Body fat
is estimated from the waist, neck and height and differs by sex. An assistant reads neither the
user's sex nor their height (ADR 0208, #888).

## Decision

- **Reading:** `get_body_measurements`, shared by Bite and the connector, gives each day's lengths
  in the unit the user measures in (field names such as `waistCm` or `waistIn`) and each day's
  body fat in percent, entered or estimated, as `estimated` says. It covers up to a year.
- **Logging:** the connector's `log_body_measurements` logs today's values after asking in its
  chat, as `log_weight` does. The others keep their last value. The rows are marked as the
  assistant's (ADR 0210). Bite's `propose_measurements_log` makes a card the user applies and can
  undo, back to what the day had. Each value shows with the last of its kind, and body fat shows as
  the values would estimate it. Only builds that show the card are offered the tool (ADR 0211).
  Deleting stays the app's, for both.
- **Body fat is worked out in the database:** `body_fat_on_days()` works it out from the
  user's measurements, sex and height, which it reads as its owner; no client calls it.
  `body_fat_days()` gives the caller's body fat on each day as logged, to the app, Bite and
  assistants (the maintainer's choice), so they cannot disagree; it replaces the shared module of
  ADR 0222. `body_fat_preview()` gives it as if a card's values were logged, for Bite's card only:
  an assistant may not call it, as made-up lengths would tell it the sex and height outright.

## Alternatives considered

- **Only the body fat the user entered for assistants.** Gives away nothing of the sex or height.
  But assistants would know less than Bite, against ADR 0211.
- **The estimate in TypeScript, shared by the app and the functions (ADR 0222).** The Edge
  Functions cannot read the sex as the assistant, so they would need it from a function an
  assistant could call directly too.
- **A card for any day.** The app logs the last two weeks, but Bite's weight card is of today, and
  a card of today is plainest to undo.

## Consequences

- With the waist, neck and hips beside an estimated body fat, an assistant can work the height
  out, and the sex from which formula fits. It gets no more than that from the logged values.
- `body_fat_preview()` and `body_fat_on_days()` stay closed to assistants;
  `measurements_for_ai.test.sql` checks it.
- A change to the formula is made in `navy_body_fat()` alone, which the sources screen cites.
- The app needs a request to read body fat, as it reads the measurements, so they load together.

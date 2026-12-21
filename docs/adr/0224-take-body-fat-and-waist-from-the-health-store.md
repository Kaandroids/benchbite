# 0224. Take body fat and waist from the health store

- **Status:** Accepted, amended by ADR-0235
- **Date:** 2026-12-16

## Context

Benchbite takes the weight from Apple Health and Health Connect (ADR 0100), but body fat and waist
recorded by a smart scale or another app had to be typed again since body measurements came in
(ADR 0222). HealthKit has both body fat percentage and waist circumference; Health Connect has body
fat, and no waist (#918).

## Decision

- **As the weight:** while the store is connected and they are read, the last 30 days' body fat
  and waist go to `import_body_measurements()` as the latest of each day, with the app or scale
  that measured them. It keeps them in `body_measurements`, marked as the store's (`from_health`,
  `source`), leaves out days outside the last 60 and values outside the table's ranges, and never
  changes a day the user logged a value of that kind.
- **Any other write makes the day the user's own,** by a trigger, so that the store no longer
  changes it: the app writes the rows directly, and so do its older builds, which cannot be made to
  send the mark (ADR 0157); Bite's cards and an assistant's writes count as the user's too. Only
  the import says, for its own writes, that they are the store's. So a value the user corrects stays
  theirs. A value from the store is corrected but not deleted in the app: deleted, it would come
  back with the next read while it is within the 30 days, as the store still holds it.
- **Body fat on a day:** entered, else from the store, else the U.S. Navy estimate (ADR 0222). An
  entered or a store's value is a row, which wins over the estimate already.
- **In the app:** a value from the store is marked with the small heart the weight card uses, and
  its history names where each entry came from. Users already connected are asked once, on
  Progress, with a card like the weight's; new connections ask for it with the others. Android
  asks for body fat alone. The mock-up was approved.
- **Not now:** writing Benchbite's measurements to the stores.

## Alternatives considered

- **Writing only through functions, as for the weight.** Closing the direct writes would break the
  builds in use, which write the rows directly.
- **A column the app sends to say a write is its own.** Older builds do not send it, so their
  corrections would stay the store's and be replaced.
- **The store winning over Benchbite.** A value the user typed would be replaced behind their back.

## Consequences

- The privacy policy and Google Play's Health declaration name body fat and waist among the data
  read.
- Undoing a Bite card over a store's value leaves the value the user's own; the next read does not
  change it.

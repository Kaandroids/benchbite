# 0192. Read older workouts without a watch's data again

- **Status:** Accepted
- **Date:** 2026-12-01

## Context

What a watch measured during a workout, its heart rate and calories, is read from the phone's health store and kept with the log (ADR 0099). Watch apps write to the store late or in parts, so a log is read again each time the app comes to the front, for a day after the workout. Whether the store is connected is kept on the phone: installing the app anew forgets it. A user who connects again then gets the last day's workouts, but the workouts done while the phone was not connected keep nothing, although the store still holds what the watch measured. Such workouts show estimated calories and no heart rate chart for good, even when a watch followed them.

## Decision

- **Once a day, the logs of the last 30 days that keep nothing a watch measured are read again** (`health_source` is null), besides the last day's, as the catch-up runs. At most 20, the latest first.
- **Connecting again reads them at once:** the day they were last read on is forgotten when the store is disconnected, and with the rest of a user's data on the device (ADR 0031).
- What is found is kept as before, with `set_workout_health()`.

## Alternatives considered

- **Reading every log of the month each time the app comes to the front:** the same result, but up to 20 reads of the store at each return, for workouts no watch measured.
- **Reading the older logs only when connecting:** fewer reads, but a workout missed while the app was not opened for more than a day would still keep nothing.
- **A longer window of a day:** the same reads each time, for a case that a daily read covers.

## Consequences

- A workout done while the store was not connected gets its heart rate, calories and chart once the phone is connected again, within a month.
- A workout no watch measured is looked for once a day for a month, which costs a read of the store each.

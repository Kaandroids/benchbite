# 0209. Show a workout's heart rate large, with its sets and zones

- **Status:** Accepted
- **Date:** 2026-12-08

## Context

A finished workout's heart rate chart (ADR 0104) sits in a card 110 points high and marks its sets
only as ticks without names. It shows the shape of a workout, but not which set raised the heart
rate or how far a rest let it fall (#835). A set keeps only when it was ticked (`logged_sets.done_at`),
not when it began. Zones of the heart rate need a highest heart rate, which most users have never
measured.

## Decision

- **The chart opens large in a modal**, from a button beside the card's title or a tap on the chart.
  The app stays in portrait: the chart scrolls sideways instead, a minute to 60 points, so that each
  set's band has room for its name.
- **Each set is a band**, "Set 3" under it and its exercise's name in a row below. A set ends when it
  was ticked and starts its own time before for a timed set, otherwise 45 seconds before, but never
  before the set before it ended. A set without a time is left out and keeps its number.
- **A touch held still for 280 ms reads the chart**: a line follows the finger, with the time, the
  heart rate, and the set at that moment by name with its values. A phone has no hover, so a touch
  that moves at once scrolls. The reading goes when the finger lifts.
- **Five zones** from 50 %, 60 %, 70 %, 80 % and 90 % of the highest heart rate, with the time spent
  in each. The highest heart rate is estimated from the age, `208 − 0.7 × age` (Tanaka et al., 2001),
  and raised to the highest any workout measured once one goes above the estimate. The screen says
  which of the two it is. The rule is a Postgres function, `max_heart_rate()`, read as the user
  through row level security, so that the connector (ADR 0205) gives the same zones and the rule can
  change without a new build (ADR 0157). The app only counts the time in each zone.
- **Each exercise's heart rate**, its average and highest from the start of its first set to a
  minute after its last, so that the rise that follows a set counts with it.

## Alternatives considered

- **A double tap to open it:** the card would have to wait before handling a single tap, and it is
  harder to find than a button.
- **Landscape on this screen:** more width, but the only screen of the app that turns.
- **Bands from the end of the rest before:** the rest timer's end is not kept, and a set started late
  would show longer than it was.
- **`220 − age`:** better known, but further from measured maxima than Tanaka's formula, above all for
  older people.
- **Only the highest measured:** a new user, or one who never trained hard with a watch, would get
  zones counted from too low a maximum.
- **The rule in the app:** one read fewer to build, but the connector would need a copy of it, and
  changing it would wait for every old build to go.

## Consequences

- The heart rate of each set can be read on the phone, without making the card heavier.
- A band's start is an estimate for sets that are not timed; its end is exact.
- Zones read the profile's birth year and the logs' highest heart rate, with no new data kept. The
  connector's role gets `max_heart_rate()` with the tool that reports zones.
- Workouts from other apps keep no heart rate over their time, so they have no chart to open.
  Following the chart live during a workout needs the watch to send its samples (#867).

# 0177. Start the later sets with the set just logged

- **Status:** Accepted, amended by ADR-0178
- **Date:** 2026-11-28

## Context

Each set of a workout starts with its target (ADR 0138): the user's own target for that set, or
the one worked out from last time. When the user does something else, say 50 kg × 20 where the
target was 60 kg × 10, the next sets still start with their targets. The next set is usually the
same as the one just done, so the weight and reps had to be changed on every set: on the phone,
and with the Crown on the Apple Watch, which turned it again and again (#744).

## Decision

- **A set done with a value typed hands its values on.** Once it is ticked, on the phone or the
  watch, the later sets of the same exercise that are not done start with its weight, reps and
  distance, and with its time as their target time. It works in `markDone()`, so the watch, which
  shows the phone's state, starts its Crown at the value handed on.
- **Always the set just logged,** the user's own targets included: a pyramid of 80, 85 and 90 kg
  gives way to the weight actually lifted, as the maintainer chose over keeping the pyramid or
  carrying the difference.
- **A set done as it started hands nothing on,** so a set ticked on its target leaves the next
  targets as they are.
- **Up to the next set done, and again when corrected.** A set hands its values on only as far as
  the next set already done, which keeps what it handed on, so a tick from the watch that arrives
  late undoes nothing newer (ADR 0109). A done set corrected hands its new values on again, and a
  timed set stopped with the phone's clock hands on its time as one stopped on the watch does.
- **What the user typed stays.** A value typed into a later set is never overwritten, and the
  values handed on stay suggestions, shown faintly as targets are.

## Alternatives considered

- **Keeping the user's own targets that differ from set to set:** a pyramid survives a heavier or
  lighter set, but the Crown has to be turned to the logged weight again on each set.
- **Carrying the difference to the target:** 5 kg lighter than planned makes every later set 5 kg
  lighter than its own target, keeping a pyramid's shape; it is harder to foresee, and the values
  are no longer the ones just lifted.
- **Carrying while the value is typed, before the tick:** the later sets would change with every
  turn of the Crown, though the set may not end as typed.

## Consequences

- A user with a pyramid who goes off it once starts the following sets at the weight lifted, and
  changes them as before.
- The rule of ADR 0138 still gives each set's target at the start of a workout.
- While the phone is out of reach (ADR 0121), the watch opens the next set as the phone last sent
  it, at its target, and starts with the values handed on once the phone takes the tick.

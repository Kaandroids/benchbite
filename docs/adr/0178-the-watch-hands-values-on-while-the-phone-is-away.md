# 0178. The watch hands a set's values on while the phone is out of reach

- **Status:** Accepted
- **Date:** 2026-11-28

## Context

ADR 0177 starts the later sets of an exercise with the set just logged, worked out on the phone in
`markDone()`. While the phone is out of reach, the watch shows the next set itself from the
phone's last state and the ticks that wait (ADR 0121), so the set opened at its old target, and the
Crown had to be turned to the weight just lifted again until the phone took the tick.

## Decision

- **The watch works out the same values while its ticks wait:** the next set starts with the
  values of the latest set of its exercise ticked here with a value changed, as the phone hands
  them on once it takes the tick (`WaitingCommands.handedOn`, mirroring `carryForward`). A tick
  keeps the values it sent for this.
- **The same limits as the phone's:** a tick with no value changed hands nothing on, and nothing
  goes past a set the phone has done. The weight, reps and distance; a timed set's target time
  stays the phone's.
- **They are shown, not sent:** the tiles and the Crown start at them, and a tick of that set sends
  only what was changed on it, as the phone then fills the rest in from the tick before.

## Alternatives considered

- **Leaving it to the phone:** nothing to mirror, but the Crown starts at the target whenever the
  phone is out of reach, which is when the watch is used alone.
- **Sending the values handed on with the next tick:** the phone would record them as typed, and
  they would hand themselves on again; the result is the same, but the phone could no longer tell
  a set changed here from one that was not.

## Consequences

- The rule lives in TypeScript and in Swift; `targets/watch-tests` covers the Swift side.
- A value typed on the phone into a later set shows on the watch as handed on until the phone takes
  the tick, which then keeps the phone's.

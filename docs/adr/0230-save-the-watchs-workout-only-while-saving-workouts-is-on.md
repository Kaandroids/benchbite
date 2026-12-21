# 0230. Save the watch's workout only while saving workouts is on

- **Status:** Accepted
- **Date:** 2026-12-21

## Context

ADR 0113 has the watch save the workout it followed to Apple Health whenever the phone saves the
log, whatever the phone's switch for saving workouts (ADR 0105) is set to. The health consent says
that Benchbite writes to the store only once saving workouts is turned on, and App Review holds an
app to what it says it does with health data (guidelines 5.1.1 and 5.1.3) (#942). The maintainer
decided on 2026-12-21 that the watch follows the switch.

The watch hears the phone only through the state the phone sends (ADR 0109), which said nothing of
the switch. The watch app ships inside the phone app, so a phone and its watch usually run the same
build. They can still differ for a while, as when the watch installs the update later than the
phone.

## Decision

- **The phone tells the watch whether it saves workouts.** The state carries `savesWorkouts`: the
  store is connected and saving workouts is on, as the phone decides for its own workouts. It is
  sent with every state, so a change of the switch reaches the watch with the next one. The
  protocol's version stays 1: the field is new, and the watch reads it as optional.
- **The watch saves its workout only while the phone says so.** When the phone ends a workout it
  saved, the watch closes the workout of its session. It saves it to the health store
  (`finishWorkout`) when the latest state says `savesWorkouts`. Otherwise it leaves it out
  (`discardWorkout`), as it already does for a workout the phone lets go of.
- **The session still runs with saving off.** It keeps the app running for the rests (ADR 0114),
  and measures the heart rate and the calories for the watch and the phone while the workout runs
  (ADR 0116) and for the watch's summary (ADR 0119).
- **A phone that does not say counts as not saving.** A state without `savesWorkouts`, from a build
  before this one, leaves the workout out. That is what the consent promises, and the watch only
  meets such a phone until both run the same build again.
- **The phone's own saving and its dedupe stay as they are.** With saving on, the watch saves its
  workout and the phone finds it as another app's workout over the log's time. It then writes
  none of its own, or takes its own out again (ADR 0105). With saving off, neither writes a
  workout.

ADR 0113's "always, whatever the phone's own saving is set to" is replaced.

## Alternatives considered

- **Keeping the watch's saving apart from the switch, and saying so in the consent:** the user
  would have no way to keep Benchbite out of the store, and the consent and the switch would say
  different things. The maintainer chose the switch.
- **Not running the session with saving off:** the watch app would be suspended with the wrist
  down. Its rests, its heart rate on the phone and its summary would be lost, which ADR 0113 runs
  the session for.
- **Saving for a phone that does not say, as before:** it would write to the store against the
  consent, for as long as the builds differ.
- **Sending the switch with each ended workout instead of with the state:** it would say what the
  switch was when the workout ended, not now. That needs the setting kept with the ended workouts
  on the phone, and differs only when the user flips the switch in the seconds the end takes to
  reach the watch.

## Consequences

- With saving off, a workout followed on the watch reaches no Activity ring, as one logged on the
  phone alone does not.
- Whether the heart rate and calories a discarded workout measured stay in the store is not
  documented (ADR 0113). The phone reads them from the store for the log's heart rate (ADR 0104).
  This is to be checked on a phone with saving off; if they are gone, a log followed on the watch
  keeps no heart rate while saving is off.
- Turning saving on during a workout makes the watch save it when it ends, as the phone then
  saves its own.
- The privacy policy still says the watch saves the workout in Apple Health, without naming the
  switch. It now says more than happens. Rewording it needs a new version of the text by migration
  (ADR 0225), which the maintainer decides on apart from this change.

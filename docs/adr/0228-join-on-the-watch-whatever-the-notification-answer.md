# 0228. Join on the watch whatever the notification answer

- **Status:** Accepted
- **Date:** 2026-12-21

## Context

ADR 0112 has the watch's Join ask for its notifications and join only once they are allowed:
without them the watch could not signal a rest with the app closed, and the phone then left its
rests to the watch. A user who says no cannot follow the workout on the watch at all, its sets, its
heart rate and its finish included. App Review may take that as making a feature hang on a
permission it does not need (guideline 5.1.1) (#941).

ADR 0114 has since changed who signals the rest: the phone keeps its notification as a stand-in and
drops it only for the rest the watch says, in its sign, that it signals. The watch says so only
while it is allowed to notify, so a watch without notifications leaves every rest to the phone.

## Decision

- **Join joins whatever the answer.** It still asks for notifications first, so that the question
  comes when the user picks the watch, as before; it then sends `join`, allowed or not. A user asked
  before is not asked again by the system, and joins at once.
- **The phone keeps signalling the rests of a watch without notifications.** Nothing changes on
  the phone: the watch's sign carries no rest while it may not notify (ADR 0114), so the phone's
  notification comes when the rest ends, as without a watch.
- **The hint stays where Join is.** Once notifications were refused, the join screen says that rest
  alerts stay on the iPhone, and where to allow them to get them on the watch. It shows before
  Join while they stay refused; right after a first no, only until the watch has joined, which is
  usually a moment.

ADR 0112's rule that joining needs the watch's notifications is replaced.

## Alternatives considered

- **Keeping joining behind notifications:** the watch's workout, its heart rate and its log on the
  wrist would hang on a permission only the rest's alert needs.
- **Not asking at Join, only once a rest starts:** the question would come mid-set, with the wrist
  busy, and a rest's first alert would be missed while it is asked.
- **Showing the hint on the workout's screens too:** would show beside every set for the whole
  workout; the join screen is where the user decides, and the phone signals the rests meanwhile.

## Consequences

- Every user can follow the workout on the watch; with notifications refused, rests are signalled
  by the phone, as ADR 0114 already does for a watch that is not heard.
- With the app open on the wrist, the watch may still tap at a rest's end beside the phone's alert,
  as a watch started from the phone without notifications (ADR 0115) already did.
- The join screen's hint reads differently in English, German and Turkish.

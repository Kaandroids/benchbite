# 0227. Continue to the notification permission without Not now

- **Status:** Accepted
- **Date:** 2026-12-21

## Context

App Review rejected 1.0.0 again under guideline 5.1.1(iv), as it did for Apple Health (ADR 0219):
the onboarding's reminders step, shown before the system's request for notifications, asked with
"Turn on reminders" and offered "Not now", which put the request off. The question about rest
alerts when the first workout starts had the same shape, "Allow" and "Not now", and would be next.

## Decision

- The reminders step has one button, Continue. It always leads on to the system's request; a no
  there moves on without reminders, as before. The time picker and the training days stay.
- Where notifications are allowed already, as on a second onboarding on the phone or on Android 8
  to 12, which allow them by default, no request follows Continue. The step then also offers Not
  now, to go on without reminders, since the app has no reminders setting yet.
- The rest alerts question has one button, Continue, and cannot be dismissed; the system's request
  follows. It is still asked once, and only while notifications are undecided.
- The message after notifications were turned off in the phone's settings keeps Not now beside
  Open settings: it asks for no permission, and Apple suggests pointing to Settings there.
- The end-to-end flows start with notifications denied, so neither request appears in them.

## Alternatives considered

- **Drop the reminders step and ask from Settings.** The app has no reminders setting yet, so a
  user would have no way to turn them on; a later change can add one.
- **Ask for the system's permission with no message first.** The iOS dialog for notifications says
  nothing of why, so the message keeps the reason in front of the request.

## Consequences

- Both questions pass guideline 5.1.1(iv).
- A user who wants no reminders says no in the system's dialog, or with Not now where no dialog
  comes; turning them on later needs the phone's settings until the app gets a reminders setting.

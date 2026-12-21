# 0219. Continue to the health permission without Not now

- **Status:** Accepted, amended by ADR-0235
- **Date:** 2026-12-15

## Context

App Review rejected 1.0.0 under guideline 5.1.1(iv): the sheet before Apple Health's permission
(ADR 0166) asked with "Agree and continue" and offered "Not now", which let the user close it and
put off the system's request. Apple wants such a message to read "Continue" or "Next" and always to
lead on to the system's request. The sheet before saving workouts to the store (ADR 0105) had the
same Not now.

## Decision

- The sheets before the store's permissions, to read and to write, have one button, Continue, and
  no Not now. Saying no is left to the system's own dialog. Tapping the scrim or the back button
  still closes them, as any sheet.
- The consent sentence says "By continuing" in place of "By agreeing"; it still names the purposes
  and links the privacy policy, so Continue stays an explicit act under GDPR Art. 9(2)(a). The
  text's version becomes 2026-12-15, and the privacy policy names the button.
- The sheet pointing Android 9 to 13 to Google Play for Health Connect keeps Not now: it asks for
  no permission.
- The cards asking to read a kind on Today, History and Progress (ADR 0100, 0103, 0106) keep
  their Not now for now. On iPhone only a user who connected Apple Health before that kind was
  read sees them, so a new install, as App Review uses, does not; on Android they also follow a
  kind left off in Health Connect's dialog.

## Alternatives considered

- **Keep "Agree and continue" for the consent and add a Continue sheet before the system.** Two
  sheets in a row for one step, and the first would still be a custom message before the request.
- **Ask for the consent with a box to tick, then Continue.** ADR 0166 rejected the box: a clearly
  worded sentence with the button is an explicit act on its own.

## Consequences

- The sheets pass guideline 5.1.1(iv); the recorded consents show which text was given.
- Guideline 5.1.1(iv) may still apply to those cards once a new kind is read and installed apps
  show them.
- A user who opens the sheet by mistake closes it with the scrim, or says no to the system.

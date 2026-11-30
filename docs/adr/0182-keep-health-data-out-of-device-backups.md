# 0182. Keep health data out of device backups, and settle the rest of the release hardening

- **Status:** Accepted
- **Date:** 2026-11-30

## Context

A review before the first release (#56) listed what had to be settled before real users arrive.

The app keeps a few values on the device in expo-sqlite's key-value store, beside the auth session
(ADR 0004). That store lives in the app's documents, which go into iCloud backups on iOS and into
Google's backups on Android, where `allowBackup` is on. Among its values were:

- **the onboarding draft** (ADR 0011): sex, birth year, height, weight and goals, until the
  onboarding is finished;
- **the workout in progress**: the sets the person logs, until the workout ends;
- **the session**, and small settings such as the reminders' time or whether a health app is
  connected.

Photos, voice messages and the data export are written to the cache, which neither system backs
up. What the app reads from Apple Health and Health Connect is sent to the server and not kept on
the device.

Apple's guideline 5.1.3 does not allow health information in iCloud, and
`docs/store-privacy.md` tells App Review it is not kept there.

The review also listed the production auth settings, the supply chain and the trust in the plan
that `complete_onboarding` saves.

## Decision

- **The onboarding draft is kept in memory only.** It is never written to the device; a draft an
  earlier version stored is removed when the app starts. An onboarding left when the app closes
  starts again from the beginning. Whether the onboarding was finished is still stored, so a
  finished one never shows again.
- **The workout in progress stays in the store.** It holds only what the person logged, nothing
  from a health app, and it lives on the device only until the workout ends. Losing it when iOS
  closes the app in the background would cost a whole workout.
- **The session and the settings stay in the store and in backups,** so that a guest who moves to
  a new phone through a backup keeps their account (ADR 0004).
- **The rest of #56 is left as it is, by decision:**
  - the password rule stays at eight characters with no rules on its characters, as NIST SP
    800-63B advises: it recommends against composition rules;
  - no multi-factor authentication is offered;
  - the supply chain keeps pnpm's default release age and CI's Deno 2.x;
  - the plan `complete_onboarding` saves stays the app's, checked for its size and weekdays: a
    changed client can only spoil its own plan.

This amends ADR 0004 and ADR 0011.

## Alternatives considered

- **Keeping nothing on the device:** the session has to be kept, or every start signs the person
  out and a guest loses their account; the workout in progress would be lost whenever the app is
  closed in the background.
- **Turning backups off for the app:** the simplest, but a guest who moves to a new phone would
  lose their account.
- **A second store kept out of backups** for the draft and the workout: both kept, but it needs a
  native call on iOS and a second database, for a draft of a few minutes.
- **Encrypting the store** (a key in the Keychain or Keystore): it guards against someone reading
  the device, but the backups would still carry the data, and keeping it out of them takes the
  same work as a second store.

## Consequences

- A person who closes the app halfway through the onboarding answers its questions again.
- A draft an earlier version stored is removed as a key, but SQLite can keep its bytes in the
  database file until the space is used again, so a backup taken soon after may still carry them.
  This happens once, to someone who updates in the middle of the onboarding, before the first
  release; the file is not vacuumed for it.
- A value with health data that is added to the device later is kept in memory, or out of
  backups, and recorded here.
- Any item of #56 left as it is can be taken up again: the leaked-password check, for example,
  comes with Supabase's paid plan.

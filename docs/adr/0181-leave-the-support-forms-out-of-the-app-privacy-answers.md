# 0181. Leave the support forms out of the App Privacy answers

- **Status:** Accepted
- **Date:** 2026-11-30

## Context

ADR 0155 declares to Apple what the app collects, in the privacy manifest and the App Privacy
answers, and keeps both in step with the privacy policy. ADR 0180 then added Contact us and Report
a bug, which send support a message, a reply address, up to three screenshots and, when the person
leaves them on, technical details (the app, the system, the device and the language). With every
message go the account id and the app's language.

The types are all in the manifest already, but Other Diagnostic Data is declared not linked to the
user, while a bug report sends the device and system with the reply address. Apple's
[optional disclosure](https://developer.apple.com/app-store/app-privacy-details/) lets an app leave
out data of customer service requests when it is not used for tracking, advertising or other
purposes; is collected only now and then, by the person's choice, outside what the app is for; is
shown in the form, with the person's name or account; and is sent by the person each time.

## Decision

- **What the support forms send is left out of the manifest and the App Privacy answers,** under
  Apple's optional disclosure. `docs/store-privacy.md` says why, and lists what they send.
- **Both forms say that the message goes with the account and the app's language,** in a line
  under the reply address, so that all they send is shown before it goes.
- **Play's Data safety covers them,** as Play has no such exemption: every type they send is
  already in its answers, as optional.
- **The privacy policy names them** (ADR 0180), so the three texts of ADR 0155 say the same except
  for customer service requests, which Apple's answers leave out.

This amends ADR 0155 and ADR 0180.

## Alternatives considered

- **Declaring Other Diagnostic Data as linked to the user:** no exemption to keep true, but the
  store page would show diagnostics tied to the account for data that reaches support only when a
  person writes.
- **Declaring nothing more and saying nothing:** the declaration would hold, but the next person to
  compare the policy with the manifest would see a gap without a reason.

## Consequences

- The exemption holds only while the forms send nothing on their own, show what they send, and
  their messages serve only to answer. If one of these stops, the types they carry are declared,
  with Other Diagnostic Data linked to the user.
- A change to what the forms send changes `docs/store-privacy.md` with it.

# 0179. Limit auth emails with the Send Email Hook

- **Status:** Accepted
- **Date:** 2026-11-28

## Context

Supabase Auth sends the emails with a code: to confirm an address at sign-up, when a guest adds
one or an account changes it, and to reset a password, each one sent again on request. It limits
them only for all users together (`email_sent`, 500 an hour) and by a wait between two emails of
one user (`max_frequency`, two minutes). A guest adding an address needs no captcha (ADR 0171),
and Auth sends the email before it writes to the database, so no trigger can stop it. One person
could then send codes to anyone's address, up to the shared limit (#740).

## Decision

- **Auth hands every email to an Edge Function,** `send-auth-email`, through its Send Email Hook,
  instead of sending it by SMTP. Auth signs each call with the hook's secret, which the function
  checks (Standard Webhooks).
- **Five a day per account and per address:** `count_auth_emails()` counts the emails of the last
  24 hours, and a request past five for its account or for any of its addresses is refused and not
  counted. A secure email change sends two, one to each address, and counts both. The addresses
  are kept as hashes, and the rows go after two days. They name the user by id with no foreign
  key, as a sign-up's code is sent before its user is written.
- **The emails are as before,** from the same layout and words (ADR 0175, `authCodeEmail()`), in
  the user's language, sent through Lettermint's API, and locally to Mailpit. The Go templates in
  `supabase/templates/` stay, for SMTP if the hook is ever switched off.
- **A refusal the app explains:** the function answers status 200 with an error of 429 and
  `too_many_emails`, which Auth hands the app as it is; a 429 or 5xx of the hook itself Auth takes
  as its own failure, and tells the app only `unexpected_failure`. The app says that too many codes
  were asked for today.
- **Deployed in order:** the workflow gives the function its secret, deploys the functions, and
  only then pushes the settings that switch the hook on, so that Auth never calls a function that
  is not there. This amends ADR 0030, which pushed the settings before the migrations. The file
  holds the local stack's address and secret, which guard nothing outside a developer's computer;
  the workflow puts the hosted project's in their place, from one secret, `SEND_EMAIL_HOOK_SECRET`.
  This amends ADR 0171 on how auth emails are limited.

## Alternatives considered

- **A captcha on adding an address:** it would stop a script, not a person, and the app's guest
  flow would gain a step; the limit per address protects the recipient either way.
- **A lower shared limit:** one person could still use all of it up for everyone.
- **A trigger or Auth's `before_user_created` hook:** they run for sign-ups only, and an email change
  is sent before anything is written.

## Consequences

- Every auth email depends on the function: if it fails, Auth sends no code, and the app says
  that something went wrong. Its errors are in the function's logs.
- A sixth code in a day to one account or address waits until the first of them is a day old.
- Anyone who knows an address can use up its five codes a day by asking for them, a reset each
  behind a captcha, an added address as a guest without one; the owner then gets no code to sign
  up or reset their password until the first is a day old. This is accepted: it caps what a
  stranger can send to the address, and a lock of a day passes on its own.
- An email that could not be sent is taken back from the count, so a mail service that is down
  does not use up the day's five.
- The secret is set once, in the repository's `production` environment; the workflow gives it to
  the function and to Auth.

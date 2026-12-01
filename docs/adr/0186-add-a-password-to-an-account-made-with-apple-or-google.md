# 0186. Add a password to an account made with Apple or Google

- **Status:** Accepted
- **Date:** 2026-12-01

## Context

An account made with Apple (ADR 0184) has no password, and Android offers no Sign in with Apple, so
its owner cannot log in on an Android phone. One made with Google can, but only with Google.

Supabase Auth saves a password for any account with `updateUser`. With secure password changes on
(ADR 0093), a session older than a day must first ask for a code by email (`reauthenticate`) and
send it with the password. The Send Email Hook (ADR 0179) sends only the emails it knows, and
send-password-email (ADR 0167) welcomes an account for its first password, as one made with an
email gets its first password when its address is confirmed. Auth does not tell the app whether
an account has a password.

This amends the part of ADR 0167 about the first password's email.

## Decision

- **The settings of an account without a password offer to add one** (the approved mock-up), for
  the account's own email, an Apple relay address too, which the screen shows to log in with.
  Apple and Google keep working beside it.
- **A session older than a day confirms it with a code** sent to that email, as Auth asks; the hook
  sends it (`reauthentication`) with a text of its own, "Confirm it's you".
- **The email for that first password says a password was added,** not "Your account is ready":
  `request_password_email()` picks `added` for an account with an Apple or Google identity.
- **`account_has_password()`** tells the signed-in account whether it has a password, which the
  settings use to offer adding one or changing it. A password reset with a code counts too, which
  a mark kept in the user's metadata by the app would miss.

## Alternatives considered

- **Confirming with Apple or Google again instead of a code:** a new session lets the password be
  saved at once, but it takes the provider's sheet, which Android lacks for Apple, and differs from
  how everyone else confirms by email.
- **Sign in with Apple on the web, on Android:** set aside by ADR 0184, for a secret that expires
  every six months.
- **A mark in the user's metadata:** written by the app, so it misses a password saved elsewhere
  and can be set without one.

## Consequences

- The code's email has a template of its own in `supabase/templates/`, for Auth when the hook is
  off.
- An account made with Apple or Google that resets a forgotten password, as on Android, gets the
  same "added" email.

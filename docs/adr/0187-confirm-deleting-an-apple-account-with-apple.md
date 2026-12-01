# 0187. Confirm deleting an Apple account with Apple, and revoke its token

- **Status:** Accepted
- **Date:** 2026-12-01

## Context

ADR 0184 decided that deleting an account that signs in with Apple asks the person to confirm with
Apple, so that the app can revoke Apple's tokens, as App Store guideline 5.1.1(v) asks, without
keeping a refresh token of every account. The app only has Apple's sheet on iOS, and since ADR 0186
such an account can also log in on Android with a password.

## Decision

- **delete-account takes a third proof, `{ apple: { code, clientId } }`:** the authorization code
  Apple's sheet just gave, and the bundle id it was given to. The function trades the code for
  Apple's tokens with a client secret it signs with the Sign in with Apple key (ES256, five
  minutes), and takes it as proof only when the ID token Apple answers with names the Apple
  Account the account signs in with (its Apple identity's `sub`).
- **The refresh token is revoked before the account is deleted.** If Apple cannot be reached or
  does not revoke it, nothing is deleted and the person tries again.
- **Another Apple Account than the account's** is refused (`apple_mismatch`), and its grant is left
  alone, as it may sign in to an account of its own; a code Apple refuses, as one used or older
  than five minutes, is refused too (`apple_refused`).
- **The key lives in the functions' secrets:** the .p8 file's text as `APPLE_PRIVATE_KEY`, a secret
  of the repository's production environment that the deploy puts on one line; the key's id and
  the team's are no secrets and are written in the workflow. Without the key, the Apple proof is
  refused as unavailable.
- **On Android, and wherever Apple's sheet is not offered,** the account confirms with the email
  code as before (ADR 0095), and Apple's token is not revoked: there is none to revoke without the
  sheet. The person can remove Benchbite from their Apple Account's settings.
- The email code and the password stay proofs for such an account too; the screen offers Apple
  where it can.

## Alternatives considered

- **Keeping each Apple account's refresh token from when it signs in:** a revoke without the sheet,
  on Android too, but a token of every Apple account kept on the server, as ADR 0184 set aside.
- **Revoking after the deletion, and deleting even if it fails:** the account would go, but its
  grant could stay with Apple with nothing left to retry it from.
- **Checking the ID token's signature against Apple's keys:** it comes straight from Apple, over TLS,
  in answer to a request signed with the key, so its claims are Apple's already.

## Consequences

- The deploy needs `APPLE_PRIVATE_KEY` in the production environment, and fails without it.
- This amends ADR 0095's proofs, and settles ADR 0184's deletion with Apple.

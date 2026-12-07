# 0204. Remove the RevenueCat customer with the user

- **Status:** Accepted
- **Date:** 2026-12-07

## Context

The app makes every user RevenueCat's customer by their Supabase user id, guests too, as soon as it
reads the store's prices (ADR 0201). RevenueCat keeps that customer, with the store's transactions
once the user buys, until it is deleted. Deleting a user removed their rows, files and export
(ADR 0087, 0169), but not the customer, while the privacy policy says that deleting an account or
guest data deletes it at RevenueCat too, within the 28 days it names.

RevenueCat's API removes a customer with `DELETE /v1/subscribers/{app_user_id}` and the project's
secret key, which the webhook already uses (ADR 0200). Deleting the customer does not cancel a store
subscription; the store keeps billing until the user cancels there.

## Decision

- **Deleting a user removes their RevenueCat customer**, in the one place every deletion goes
  through: from the app, from the website's link and for guests inactive for 90 days.
- **It goes before the user**, with the files: if RevenueCat cannot be reached the user is kept and
  the deletion answers that it failed, so that it is tried again, as when the files cannot be
  removed. A customer RevenueCat does not know counts as removed.
- **Without `REVENUECAT_SECRET_KEY`** nothing is removed, as locally and in the tests, where no
  customer exists.

## Alternatives considered

- **Removing the customer after the user, and only logging a failure:** a deletion would never
  wait on RevenueCat, but a failed call would leave the customer for good, against what the
  privacy policy promises.
- **Not making guests customers until they buy:** fewer customers to remove, but the plans need
  the SDK to show the store's prices (ADR 0201).

## Consequences

- A deletion depends on RevenueCat's API as well as on Storage and Auth.
- A store renewal of a deleted user's subscription makes RevenueCat create the customer again; the
  webhook finds no account for it and writes nothing (ADR 0200).
- Each guest the scheduled removal deletes costs one call to RevenueCat.
- An app still signed in as a user deleted elsewhere, as through the website, keeps RevenueCat set
  to that user until it starts a new session, and RevenueCat creates the customer again if the app
  asks for it in between.

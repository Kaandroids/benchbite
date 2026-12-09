# 0214. Declare purchase history for the app's working only

- **Status:** Accepted
- **Date:** 2026-12-09

## Context

ADR 0155 declared what the app collects, in its privacy manifest and in App Store Connect's App
Privacy, and expected purchases to add purchase history (#434). Purchases came through RevenueCat
(ADR 0200–0203): it keeps each user's purchases, renewals and trial under the user id, which an
account's email belongs to (ADR 0201), and the webhook writes the plan into the database.

RevenueCat asks every app that uses it to declare Purchase History for App Functionality and for
Analytics, the second for its dashboards of customers, revenue and experiments. Its own SDK
manifest declares Purchase History for App Functionality only, and as not linked.

The privacy policy, in English, German and Turkish, promises in its summary that Benchbite uses no
tracking or analytics tools, and names RevenueCat's purpose as managing purchases and fetching the
store's prices.

## Decision

- **Purchase History is declared,** in the privacy manifest and in App Privacy, as **linked** to
  the user, for **App Functionality** only, and not for tracking. It is linked because the
  RevenueCat customer is the user id.
- **Neither Purchase History nor the User ID is declared for Analytics.** RevenueCat manages
  purchases for the app; its dashboards are not used to study users or their purchases.
- **Google Play's Data safety** declares Purchase history the same way, optional and for App
  functionality.

## Alternatives considered

- **Analytics as well, as RevenueCat asks:** safe against declaring less than is done, but it would
  make the privacy policy's promise untrue, and changing that promise is a new version of a text the
  lawyer approved, asked of every user again.
- **Not linked, as RevenueCat's own manifest says:** true for an app with anonymous ids, not for one
  whose RevenueCat customer is the account's user id.

## Consequences

- Using RevenueCat to study users and their purchases, such as experiments or charts of customer
  cohorts, would first need the privacy policy changed and Analytics declared here.
- The manifest takes Purchase History with the next build; the answers in App Store Connect hold
  from when they are published.

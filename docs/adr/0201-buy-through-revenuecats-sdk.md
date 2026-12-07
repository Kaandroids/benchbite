# 0201. Buy through RevenueCat's SDK

- **Status:** Accepted
- **Date:** 2026-12-07

## Context

Premium is sold in the App Store through RevenueCat (ADR 0078, #434), and its webhook writes the
plan for the account whose Supabase user id is RevenueCat's customer (ADR 0200). The app has to
read the plans' prices from the store, in the user's currency, in place of the planned prices it
shows, and RevenueCat has to know whose purchase it is before anyone buys.

RevenueCat's React Native SDK, `react-native-purchases`, installs on iOS from version 12 through
Swift Package Manager only, which Expo supports only as a preview in SDK 58; the app's other
native modules install through CocoaPods. Version 11 installs through CocoaPods.

RevenueCat knows one app in the App Store, `com.benchbite.app`; the development build has a bundle
id of its own (ADR 0096). Its Test Store buys without a store, for any bundle id, with a key of its
own, and those purchases cost nothing.

## Decision

- **Version 11 of `react-native-purchases`**, through CocoaPods. Dependabot proposes no major
  version of it; moving to 12 waits for Expo's support of Swift Package Manager to be stable.
- **The key follows the build:** the release build on iOS uses the App Store app's public key,
  kept in the code as it is no secret. A development build uses the Test Store's key from
  `EXPO_PUBLIC_REVENUECAT_TEST_STORE_KEY` in `.env.local`, which is not committed, or none. It is
  read only in development, so that it is left out of a release build's bundle, and
  `pnpm build:ios:release` fails if the built bundle holds it, as Expo reads `.env.local` for a
  release too. Android
  has none until Google Play is set up.
- **RevenueCat's customer is the signed-in user**, guest or account: the SDK starts with the user's
  id once there is a session, and logs in whoever signs in after. RevenueCat's own anonymous ids
  are never used, and the app never logs out of RevenueCat. A guest's id stays theirs when they
  create an account, so nothing needs to move then; guests cannot buy (ADR 0078).
- **The prices come from the current offering**, its yearly and monthly packages, formatted by the
  store. The yearly price per month is the store's, and the saving is rounded down, so that it
  never says more than the user saves. Until the store answers, when it cannot, and without a key,
  the plans show the prices set in App Store Connect for Germany.

## Alternatives considered

- **Version 12 through Swift Package Manager:** the SDK's current version, but on a preview of Expo
  and the only package of the app installed that way.
- **Starting RevenueCat with its anonymous id and logging in on purchase:** would leave purchases
  that the webhook cannot place if logging in failed, and RevenueCat would alias the ids.
- **Starting RevenueCat only for accounts:** guests see prices too, which need the SDK; their ids
  only become RevenueCat customers, which costs nothing.
- **Committing the Test Store key:** simpler to set up, but anyone could buy with it for free.

## Consequences

- The SDK is native code, so the app needs a new development build (`pnpm native:dev`).
- A development build shows the store's prices only with the Test Store key and an offering in the
  Test Store; without them it shows the planned prices.
- Every user who opens the app becomes a RevenueCat customer, guests too.
- Buying, restoring and the trial's eligibility follow in their own change (#434).

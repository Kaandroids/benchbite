# 0185. Sign in with Google in a module of our own

- **Status:** Accepted
- **Date:** 2026-11-30

## Context

ADR 0184 signs in with Google's native sign-in on iOS and Android, and asks for a nonce with every
ID token. Expo has no module of its own for Google. The common one,
`@react-native-google-signin/google-signin`, takes a nonce only in its licensed version, and its
free version is built on Google's legacy Android sign-in, which Google has deprecated for Credential
Manager. Google's own SDKs take a nonce on both systems: Credential Manager's
`GetSignInWithGoogleOption` on Android, and the Google Sign-In SDK on iOS.

ADR 0184 also left open what logging in with Apple or Google does to a guest.

## Decision

- **A native module of the app's own, `modules/google-sign-in`,** with one call: given the nonce's
  hash, it shows Google's sheet and gives back the ID token, or nothing when the person closes it.
  Android uses Credential Manager with the Sign in with Google option, iOS the Google Sign-In SDK.
  The app gives the token and the nonce to Supabase as it does Apple's.
- **One flow for both providers:** `src/account/id-token.ts` makes the nonce, links a guest's
  identity or signs in, and says when an identity is taken; `apple.ts` and `google.ts` only ask
  their provider for the token.
- **Google's client ids are in the app's config,** as they are in every build and name the app to
  Google, not secrets: the web client, whose id Google's tokens carry on Android, and an iOS client
  for each bundle id, the release's and the development build's. A config plugin of the module
  writes them where each system's SDK reads them. A build without the web client's id offers no
  Google sign-in, and on iOS none without the bundle id's iOS client either.
  Google matches the Android clients by package and signing key, so they are not in the config.
- **Supabase lists the web client and both iOS clients** as Google's client ids, and checks the
  nonce.
- **Logging in with Apple or Google leaves a guest's data behind,** as logging in with an email
  does. Only creating an account links the identity to the guest; logging in signs in to the
  account the identity already has.

## Alternatives considered

- **The licensed version of `@react-native-google-signin/google-signin`:** nonce and Credential
  Manager ready-made, but a paid licence for a single call, and a dependency on its updates.
- **Its free version, without a nonce:** the least work, but Supabase would skip the nonce check
  for Google, against ADR 0184, and Android would stay on a deprecated SDK.
- **Google's web sign-in (OAuth redirect):** set aside by ADR 0184.

## Consequences

- The module is native code: a change needs a new development build, and Google's SDKs are kept up
  to date by hand.
- Google Cloud needs a web client, an iOS client per bundle id, and an Android client per package
  and signing key: the development build's debug key, and for the release the Play App Signing key.
- The OAuth consent screen needs the privacy policy's address (#44).

# 0184. Sign in with Apple and Google

- **Status:** Accepted
- **Date:** 2026-11-30

## Context

Accounts are made with an email address and a password (ADR 0031), confirmed with a code
(ADR 0091). People expect to sign in with the Apple ID or Google account they already have, and an
account matters more now: premium needs one (ADR 0078), and a guest's data is lost with its session
(ADR 0005).

The App Store asks for Sign in with Apple once an app offers another company's sign-in on iOS
(guideline 4.8), and for the app to revoke Apple's tokens when an account that used it is deleted
(guideline 5.1.1(v)).

Supabase Auth takes an ID token from the system's own sign-in (`signInWithIdToken`) and can link
one to the user that is signed in (`linkIdentity`), so a guest's id, and with it all their data,
can stay as it does when a guest adds an email (ADR 0031).

## Decision

- **Both, in the same release:** Continue with Apple on iOS, Continue with Google on iOS and
  Android. Email and password stay, for anyone without either or who would rather not use them.
- **On the screens to create an account and to log in, under the email form** (the approved
  mock-up): the form first, then "or", then Apple, then Google. Apple's button is its own
  component (`AppleAuthenticationButton`), as Apple's rules ask; Google's follows Google's.
- **Native sign-in, ID tokens only:** `expo-apple-authentication` on iOS, Google's native sign-in
  on both systems. The app hands the token to Supabase, which checks it against Apple's or Google's
  keys and the app's client ids. No web sign-in, so Apple's provider needs no secret.
- **A nonce with every token:** the app makes one, gives the provider its SHA-256 and Supabase the
  nonce itself, which Supabase compares with the hash in the token, so a token caught on the way
  cannot be used again. Signing in also sends the captcha token, as with a password (ADR 0171).
- **A guest links, everyone else signs in:** a guest's Apple or Google identity is linked to the
  guest (`enable_manual_linking`), who becomes an account with the same id and data. Someone without
  a session signs in, and an account is made for an identity Supabase has not seen.
- **An identity another account has** cannot be linked (`identity_already_exists`): a sheet offers
  to log in to that account instead, which leaves the guest's data behind as logging in by email
  does, or to stay a guest.
- **Deleting an account that used Apple** asks the person to confirm with Apple, in place of the
  email code (ADR 0095). The Edge Function trades the authorization code that comes with it for
  Apple's tokens and revokes them, as guideline 5.1.1(v) asks, then deletes the account. Google has
  no such rule; its accounts keep the email code. This amends ADR 0095.
- **The account's email is the one the provider gives,** an Apple relay address when the person
  hides theirs. Emails to relay addresses need Benchbite's sending domain registered with Apple.
  Such an account has no password, so the settings do not offer to change one.

## Alternatives considered

- **Sign-in in a web view (OAuth redirect):** one flow for both providers, but a browser sheet in
  place of the system's own, and Apple's provider would need a secret that expires every six
  months.
- **Apple only, or Google only:** Google alone is refused on iOS (4.8); Apple alone leaves Android
  without a quicker way in.
- **Keeping Apple's refresh token to revoke it on deletion:** no extra step when deleting, but a
  token of every Apple account kept on the server, for a step that happens once per account.
- **Linking by email address:** Supabase can join identities with the same confirmed email, but an
  Apple relay address never matches, and joining on email alone would hand an account to whoever
  controls an address.

## Consequences

- The release build and the development build need the Sign in with Apple capability
  (`ios.usesAppleSignIn`), and Supabase lists both bundle ids as Apple's client ids.
- Google needs OAuth clients for iOS, Android and the web client Supabase checks, and its consent
  screen needs the privacy policy's address (#44).
- The privacy policy names Apple and Google as sign-in providers and what they share: the email
  address, and a name if the person gives one.
- A linked identity can only be unlinked while another way in is left; the app offers no unlinking.

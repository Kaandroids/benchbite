# 0218. Sign in with Apple and Google on the consent page

- **Status:** Accepted
- **Date:** 2026-12-10

## Context

The connector's consent page on the website signs in with email and password only (ADR 0205). The app signs in with Apple and Google through their native sheets and ID tokens (ADR 0184, ADR 0185). An account made with Apple or Google has no password until one is added in the app, so it could not connect an assistant (#846). The approved mock-up of the consent page has "Continue with Apple" and "Continue with Google" below the email form.

The website loads no content from third parties, as the privacy policy says, Cloudflare's captcha aside.

## Decision

- **The consent page signs in through Auth's web OAuth flow:** `signInWithOAuth` sends the person to Apple's or Google's own page. Auth's callback then returns them to the consent page with the request's `authorization_id`, and the page trades the code for the session (PKCE), its verifier kept in the tab's storage. No script of Apple's or Google's runs on our page.
- **The same accounts as the app's:** Apple's user identifier is the same for every app and Services ID of the team, and Google's for every client. A sign-in on the page therefore finds the account the app made.
- **Apple:**
  - A Services ID, `com.benchbite.web`, is listed first among Apple's client ids, with the Supabase project's callback as its return URL.
  - Apple's client secret is a JWT that Apple takes for at most six months. The deploy signs a new one each time it pushes the settings (`.github/scripts/apple-client-secret.mjs`), with the Sign in with Apple key of ADR 0187, valid for 180 days.
- **Google:** the existing web client, first among Google's client ids, gets the project's callback as a redirect URI. Its secret is a secret of the production environment, `GOOGLE_WEB_CLIENT_SECRET`.
- **The return needs no allow-list entry:** the consent page is on the site URL's host, which Auth allows already. An entry for the local site is left out, as `config.toml` is pushed to the hosted project, which would then send its tokens to whatever runs on a visitor's port 4321.
- **A sign-in with an identity that has no account makes one,** as the app's sign-in does (ADR 0185). The page then shows that connecting needs Premium, which only the app sells.

## Alternatives considered

- **Apple's and Google's JavaScript sign-in with ID tokens (`signInWithIdToken`):**
  - For: no client secrets.
  - Against: it loads their scripts on the consent page and opens popups, against the website's promise of no third-party content.
- **Ask for a password first:** this sends the person to the app before they can connect. It is the workaround the help page names, not a sign-in.
- **A manually renewed Apple secret:** it stops working silently after six months.

## Consequences

- Apple's web sign-in depends on deploys. A project not deployed for 180 days loses it until the next deploy.
- Apple's web sign-in cannot be tried locally: Apple returns only to https addresses it knows. Google's can, with the web client's secret in `supabase/.env`.
- A sign-in with an unknown identity leaves an empty account, as in the app.
- Apple and Google learn that the person signs in to Benchbite, as in the app. The privacy policy's § 7a names the sign-in.

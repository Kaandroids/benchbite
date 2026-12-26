# Deployment

How the hosted Supabase project and the website are deployed and monitored, and how to install a
release build on an iPhone. To run everything locally, see [Development](development.md).

## Deploy the Supabase project

The hosted Supabase project is deployed by the **Deploy Supabase** workflow in GitHub Actions
([ADR 0030](adr/0030-deploy-supabase-from-github-actions.md)). It links the project, applies new
migrations, deploys the Edge Functions, and pushes the settings in `supabase/config.toml` last, so
that the Send Email Hook is never switched on before its function is there
([ADR 0179](adr/0179-limit-auth-emails-with-the-send-email-hook.md)). It reads `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_ID` and
`SUPABASE_DB_PASSWORD` from the repository's `production` environment, with `SMTP_PASSWORD`, the Lettermint project token that sends the account emails ([ADR 0091](adr/0091-confirm-accounts-with-a-code.md)), `TURNSTILE_SECRET_KEY`, the secret of the Turnstile widget that guards sign-ups and sign-ins ([ADR 0171](adr/0171-check-sign-ups-with-cloudflare-turnstile.md)), which the workflow also gives the `send-contact-message` function for the website's contact form ([ADR 0180](adr/0180-a-contact-form-instead-of-a-phone-number.md)); deploy the website first, which holds the widget's page; and `SEND_EMAIL_HOOK_SECRET`, the secret Auth signs its Send Email Hook with, which the workflow also gives the `send-auth-email` function ([ADR 0179](adr/0179-limit-auth-emails-with-the-send-email-hook.md)): `v1,whsec_` followed by 32 random bytes in base64, as `echo "v1,whsec_$(openssl rand -base64 32)"` prints. It also reads `APPLE_PRIVATE_KEY`, the text of the Sign in with Apple key's .p8 file, which the workflow puts on one line and gives the `delete-account` function, with the key's id and the team's, which are no secrets and are written in the workflow ([ADR 0187](adr/0187-confirm-deleting-an-apple-account-with-apple.md)); the deploy fails without it. Set it from the file, so that its text shows nowhere: `gh secret set APPLE_PRIVATE_KEY --env production < AuthKey_<id>.p8`. The same key signs Apple's client secret for the web sign-in on the connector's consent page, a new one at each deploy, for the Services ID `com.benchbite.web`; that sign-in also needs `GOOGLE_WEB_CLIENT_SECRET`, the secret of Google's web client, and the deploy fails without it ([ADR 0218](adr/0218-sign-in-with-apple-and-google-on-the-consent-page.md)). The Edge Functions' own
secrets, such as `GEMINI_BACKEND` and `VERTEX_SERVICE_ACCOUNT` (below) and `LETTERMINT_API_TOKEN` (a Lettermint project token, for the emails Edge Functions send, [ADR 0094](adr/0094-delete-an-account-from-the-website.md)), are set in the Supabase dashboard under Edge Functions → Secrets. Start it from the Actions tab
with **Run workflow**.

Bite calls Gemini on Vertex AI in the EU
([ADR 0153](adr/0153-call-gemini-on-vertex-ai-in-the-eu.md)). To set it up once:

1. In a Google Cloud project with billing, enable the Vertex AI API, and accept the Cloud Data
   Processing Addendum under IAM & Admin → Privacy & Security.
2. Create a service account with the Vertex AI User role alone, and a JSON key for it.
3. Set two Edge Function secrets: `GEMINI_BACKEND` to `vertex`, and `VERTEX_SERVICE_ACCOUNT` to the
   key file as base64 on one line (`base64 -i key.json | tr -d '\n'`). Keep the file out of the
   repository, and delete it once the secret is set.
4. Create a budget for the project under Billing → Budgets & alerts. It warns and stops nothing:
   the project's own spend limit does
   ([ADR 0134](adr/0134-pause-bite-at-the-providers-spend-limit.md)).

To replace a key that may have leaked, delete it in Google Cloud, create another and set the
secret again.

Premium is bought in the stores through RevenueCat, whose webhook writes each user's plan
([ADR 0200](adr/0200-take-the-stores-plan-from-revenuecat.md)). To set it up once:

1. In RevenueCat, create the project's `premium` entitlement and attach the store products to it.
2. Under Project settings → API keys, create a secret API key, and set it as the Edge Function
   secret `REVENUECAT_SECRET_KEY`. Deleting a user uses it too, to remove their RevenueCat
   customer ([ADR 0204](adr/0204-remove-the-revenuecat-customer-with-the-user.md)); without it no
   customer is removed.
3. Under Integrations → Webhooks, add `https://<project-ref>.supabase.co/functions/v1/revenuecat-webhook`
   for both environments, with an Authorization header of `Bearer ` and a random value, as
   `echo "Bearer $(openssl rand -hex 32)"` prints. Set the same text, in full, as the Edge Function
   secret `REVENUECAT_WEBHOOK_AUTHORIZATION`.
4. Send a test event from the webhook's page: the function answers 200 and writes nothing.

Give premium by hand with `give_plan()`, not with RevenueCat's promotional grants: the webhook
leaves those to RevenueCat and writes no plan for them.

The scheduled photo purge and the removal of inactive guests read the project URL and a secret
API key from the project's Vault ([ADR 0063](adr/0063-purge-chat-photos-from-a-queue.md),
[ADR 0131](adr/0131-remove-guests-inactive-for-90-days.md)). Set them once, in the dashboard's
SQL editor, with the project's reference and its `default` secret key from Project Settings →
API Keys, which `purge-coach-media` and `remove-inactive-guests` accept:

```sql
select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
select vault.create_secret('<default secret key>', 'secret_key');
```

After rotating the key, update it with
`select vault.update_secret(id, '<new key>') from vault.secrets where name = 'secret_key';`.

### Upload the exercises' videos

A batch of exercise videos ([ADR 0176](adr/0176-show-videos-of-the-exercises.md)) reaches the
hosted project in two steps: **Deploy Supabase** applies its migration, then
`pnpm import:exercise-videos <folder> --remote`, run on the Mac that made the videos, uploads the files
the hosted `exercise-media` bucket does not have yet, from the merged
`supabase/exercise-videos.json`. Between the two, the app shows the muscle map of an exercise
whose video is not there.

## Supported versions and the texts' versions

The app asks the server when it opens which versions of it are still supported and which version
of the terms and of each consent is current
([ADR 0156](adr/0156-keep-what-a-build-holds-to-on-the-server.md)). Both change by a migration
in a pull request, never by hand
([ADR 0225](adr/0225-change-the-versions-by-migrations.md)), and take effect with Deploy Supabase:

```sql
-- Builds below 1.4.0 are no longer supported on iOS.
update public.supported_app_versions set lowest_version = '1.4.0' where platform = 'ios';

-- New terms, applying on 1 March, with what changed in each language.
insert into public.agreement_versions (agreement, version, applies_at, summary)
values ('terms', '2027-02-01', '2027-03-01',
  '{"en": "…", "de": "…", "tr": "…"}');
```

The agreements are `terms`, `health_consent` and `ai_consent`. New terms come with their migration
in the pull request that changes their text, with a day to apply some weeks ahead. Publish the
text before the row takes effect, as the app links to it: after the merge, run Deploy Website
before Deploy Supabase. The texts are `website/src/legal/<locale>/<text>.md`; give the text a new
date in `website/src/legal/index.ts`
([ADR 0206](adr/0206-publish-the-legal-texts-as-markdown-on-the-website.md)). New terms are then asked of every user who finished the
onboarding ([ADR 0158](adr/0158-ask-again-when-the-terms-or-a-consent-change.md)): until the day
they apply with "Later", which brings the question back the next day, and from that day until they
accept. Write the summary in every language of the app; it is what the screen shows as "What
changed".

A new version of `health_consent` stops every user at their next start until they agree again or
withdraw, and one of `ai_consent` closes Bite and meal photos for each user until they consent
again at their next use
([ADR 0159](adr/0159-ask-for-the-consents-again-where-they-are-needed.md)). A consent's wording is
shown by the app itself: add the row only once the build with the new wording is in the stores,
in a pull request of its own, and raise the lowest supported version to that build.

For each new version, raise the matching version in `src/requirements/built-with.ts` too, in the
same pull request: it asks no one, but the next build carries it until the server answers.

In an emergency a row can be changed in the dashboard's SQL editor, followed at once by a
migration making the same change.

Raise the lowest supported version only once the newer build is in the stores. A build below it
shows "Update Benchbite" in place of the app, with a button to its store (#687), and the backend
refuses its requests (ADR 0157). Until a version is declared unsupported this way, every backend
change has to keep working for it. The button opens the app's page: `ios.appStoreUrl` in
`app.json`, from the app's Apple ID in App Store Connect. On Android it opens the Play Store's page
for the package, which needs no address of its own; `android.playStoreUrl` would only replace it.

## What the app declares to Apple

`app.json` says that the app uses no encryption beyond what is exempt
(`ios.config.usesNonExemptEncryption`) and holds its privacy manifest (`ios.privacyManifests`): the
reasons it uses certain system APIs, the data it collects, and that it does not track ([ADR
0155](adr/0155-declare-encryption-and-data-use-to-apple.md)). The watch app's manifest is
`targets/watch/PrivacyInfo.xcprivacy`. React Native's merging of the libraries' manifests into the
app's is off (`privacyManifestAggregationEnabled` in `app.json`): it links the app's manifest into
the watch app beside the watch's own, which fails the build, and for a library built from source it
would add reasons the app left out on purpose. Nothing adds a library's reasons by itself, so a new
library with native code is checked by hand. To see what a build carries, run
`APP_VARIANT=production pnpm expo prebuild --platform ios --no-install` and read
`ios/Benchbite/PrivacyInfo.xcprivacy`; the libraries' own manifests are under `ios/Pods` after `pod
install`. A module Expo ships precompiled may carry an SDK on Apple's list with neither a manifest
nor a signature: build such a module from source, in `expo.autolinking.ios.buildFromSource` in
`package.json` ([ADR 0174](adr/0174-build-the-image-manipulator-from-source.md)), and check the
built app with `find <Benchbite.app> -name PrivacyInfo.xcprivacy`. Keep the manifest, the privacy
policy and the stores' privacy details ([store-privacy.md](store-privacy.md)) in step.

## Deploy the website

The website is deployed to Netlify by the **Deploy website** workflow in GitHub Actions
([ADR 0089](adr/0089-deploy-the-website-to-netlify.md)). It builds `website/` from `main` and sends
it to Netlify's API. Start it from the Actions tab with **Run workflow**. Each deploy spends 15 of
the free plan's 300 credits a month, and the site is paused when they run out.

To set it up once:

1. In Netlify, create a project without connecting a repository, and copy its **Project ID** from
   Project configuration → General → Project details.
2. In Netlify, under Applications → Personal access tokens, create a token with an expiry date.
3. In GitHub, under Settings → Environments, create the `website` environment, limit it to `main`,
   and add the two values as the secrets `NETLIFY_SITE_ID` and `NETLIFY_AUTH_TOKEN`.
   Under Settings → Secrets and variables → Actions → Variables, add `SUPABASE_FUNCTIONS_URL`:
   `https://<project-ref>.supabase.co/functions/v1`, where the forms of the delete, withdraw
   and export pages post ([ADR 0094](adr/0094-delete-an-account-from-the-website.md),
   [ADR 0146](adr/0146-withdraw-a-consent-from-the-website.md),
   [ADR 0148](adr/0148-export-a-users-data-from-the-website.md)). The workflow stops without it.

4. Add `mcp.benchbite.com` as a domain alias of the project (Domain management → Add a domain), with
   a `CNAME` record `mcp` → the project's `netlify.app` address at the domain's DNS. It is the
   connector's address, which the built `_redirects` forwards to the `mcp` function; the Deploy
   Supabase workflow gives the function the same address as `MCP_RESOURCE_URL`
   ([ADR 0216](adr/0216-give-the-connector-a-short-address.md)). Check it after a deploy:
   `curl -si https://mcp.benchbite.com/oauth-protected-resource` answers with
   `"resource":"https://mcp.benchbite.com"`.

The token reaches the whole Netlify account, so replace it if it may have leaked. Before the site
goes live, add the phone number and VAT ID to the imprint (#844) and remove the `X-Robots-Tag` line from `website/public/_headers`, which keeps search
engines away.

## Monitoring

The app's crashes and errors go to the `benchbite-app` project in Sentry's EU region
(`https://benchbite.sentry.io`), without personal data
([ADR 0149](adr/0149-report-crashes-and-errors-to-sentry.md)). The Edge Functions' errors go to
the `benchbite-functions` project, masked and without the person
([ADR 0215](adr/0215-report-the-edge-functions-errors-to-sentry.md)): set its DSN, from the
project's settings under Client Keys, as the Edge Function secret `SENTRY_DSN` in the dashboard
(Edge Functions → Secrets). Without it the functions report nothing. Both projects email on every
new issue.

The **Monitor** workflow checks the hosted project's scheduled jobs once a day and fails, which
sends GitHub's usual email, when one stops working
([ADR 0067](adr/0067-check-scheduled-jobs-from-github-actions.md)). It checks two jobs:

- The photo purge: it fails when a deleted chat's folder has waited over an hour and a run failed
  to purge it or no call succeeded in the last 15 minutes, or when the latest call to
  `purge-coach-media` was not answered with a 2xx while folders are queued. A 401 usually means the
  secret key in Vault is outdated.
- The removal of inactive guests
  ([ADR 0131](adr/0131-remove-guests-inactive-for-90-days.md)): it fails when a guest is more than
  a day past the 90 days, or the hourly `remove-inactive-guests` job has not succeeded in the last
  two hours.
- The AI spend ([ADR 0134](adr/0134-pause-bite-at-the-providers-spend-limit.md)): it fails once
  all users' AI calls this month cost 80 % of the provider's monthly limit, and once they reach it,
  when Bite pauses for everyone until the next month. Its log says only which, never how much.
  The limit is kept in `ai_spend_limit`, in dollars; when the provider's limit changes, change it
  there with a migration.

Its log shows only counts, ages and status codes. It reads `SUPABASE_ACCESS_TOKEN` and
`SUPABASE_PROJECT_ID` from the repository's `monitoring` environment, which allows only main and
needs no approval ([ADR 0132](adr/0132-monitor-with-a-read-only-token.md)). Its token is not the
deploy's: create it under Account → Access Tokens for this project alone, with no permission but
**Database: Read**, and an expiry, such as a year; the Monitor fails once it expires, and a new one
replaces it. Start it from the Actions tab with **Run workflow** to check at once.

## Moderating profiles

Users report a profile from its menu: a reason, and the profile as it was then
([ADR 0240](adr/0240-report-profiles-and-remove-what-breaks-the-rules.md)). Each report emails
support@benchbite.com, with the photo attached and the call that removes what breaks the rules.
Look at each report within a day or two, as App Review Guideline 1.2 asks.

- **Remove** what breaks the rules in the SQL editor: the parts (`photo`, `about`, `name`,
  `username`), one of the report reasons (`photo`, `text`, `impersonation`, `spam`, `other`), and a
  note to the owner if you like, in the language they write in:

  ```sql
  select public.remove_profile_content(
    '<user id>', array['photo'], 'photo', null
  );
  ```

  The owner is emailed what was removed, why, and that they can write to support; the photo is
  deleted from Storage. If `send-profile-removal` logs "Deleting the removed photo failed", delete
  the logged path from the `profile-photos` bucket in Storage by hand: the owner was told anyway.

- **Suspend** an account that keeps breaking the rules: in Authentication → Users, open the user
  and ban them. They are signed out within the hour and cannot sign in until the ban ends; tell them
  at their address why.
- Reports and removals are deleted after 180 days. Nothing else is needed for a report you dismiss.

## Install on an iPhone

A release build runs on its own, without the dev server, against the hosted project. It needs a Mac
with Xcode and an Apple Developer account added in Xcode's settings.

> [!WARNING]
> Benchbite is still in development. The hosted database may be reset at any time, and with it every
> account, plan and workout logged in a build that uses it.

1. Create `.env.production.local` (ignored by Git) with the hosted project's values, from the
   Supabase dashboard's project settings:

   ```bash
   EXPO_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
   EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   EXPO_PUBLIC_SENTRY_DSN=https://<key>@<org>.ingest.de.sentry.io/<project>
   ```

   The URL is the project's root, without `/rest/v1`. The DSN is the `benchbite-app` project's, from
   Sentry's project settings under Client Keys ([ADR 0149](adr/0149-report-crashes-and-errors-to-sentry.md));
   without it the build reports nothing. This file takes precedence over `.env.local`, which still
   points at the local stack. Never put a secret key in it: everything in it ends up in the app.

   For stack traces Sentry can read, put an auth token, from Sentry's settings under Auth Tokens,
   in `.env.local` as `SENTRY_AUTH_TOKEN=...`: the build uploads its source maps and debug symbols
   with it. It is a secret, and never ends up in the app; without it the build still works, and
   Sentry cannot read its stack traces.

2. Connect the iPhone, trust the Mac, and turn on **Developer Mode** (Settings → Privacy & Security).
3. Build and install
   ([ADR 0161](adr/0161-build-the-app-with-scripts-in-the-repository.md)):

   ```bash
   pnpm build:ios:release                  # the one iPhone that is connected
   pnpm build:ios:release --device <udid>  # that one, when more are: xcrun devicectl list devices
   pnpm build:ios:release --no-install     # only build
   ```

   It builds Benchbite itself, not the development build, which has a name and bundle ID of its
   own ([ADR 0096](adr/0096-develop-with-a-development-build.md)), and stops with what to do when
   the file of step 1 is missing, does not name the hosted project over https, or holds a key that
   is not the publishable one; when no iPhone, more than one, or not the one named with `--device`
   is connected; or when the built app does not name the hosted project's server. Unlock the iPhone
   before it installs. The `ios/` folder (ignored by Git) is generated for one of the two builds,
   so the command makes it anew for the release; `pnpm native:dev` makes it for development again
   afterwards. Run the command again to install a newer version.

## Upload to the App Store

An upload to TestFlight and to review is an archive of the release, made on a Mac as the build
above is, with the same `.env.production.local` and Sentry token
([ADR 0213](adr/0213-archive-the-app-for-the-app-store-with-the-release-script.md)):

1. Check out an up-to-date `main`, and raise `version` in `app.json` when it is a new version for
   review (`1.0.0`, `1.1.0`, …), in a pull request of its own.
2. Archive it:

   ```bash
   pnpm build:ios:store
   ```

   It makes the checks of `pnpm build:ios:release`, gives the build the minute it is made as its
   build number, in UTC (`202612091530`), checks that the app and the watch app carry that same
   number, and opens the archive in Xcode's Organizer.

3. In the Organizer, choose **Distribute App**, then **App Store Connect**, and upload. Xcode signs
   it for distribution with the team in its settings. The build shows in App Store Connect under
   TestFlight once Apple has processed it, which takes some minutes; an email says when.

An upload refused for its build number came from an archive made in the same minute as the last
one: archive again. Like the release build, the command leaves `ios/` generated for the release.

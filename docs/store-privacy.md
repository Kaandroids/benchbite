# The stores' privacy details

What to answer in App Store Connect (App Privacy) and in Google Play Console (Data safety, Health
apps), from what the app and Bite collect. The privacy manifest in `app.json`
([ADR 0155](adr/0155-declare-encryption-and-data-use-to-apple.md)), the privacy policy on the
website and these answers say the same: a change to what the app collects changes all three. The
one exception is customer service requests, which Apple's answers leave out
([ADR 0181](adr/0181-leave-the-support-forms-out-of-the-app-privacy-answers.md), below).

## What the app collects

| Data                                                                                                         | Where it comes from                                                                                                                            | Kept                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Sex, birth year, height, weight, body measurements, activity, goals and targets                              | onboarding, the profile and Progress; the calorie targets come from them; body fat and waist also from Apple Health and Health Connect when on | with the account                                                                                                            |
| Workouts, sets, plans, steps, water, meals and foods                                                         | logged in the app, or read from Apple Health and Health Connect when on                                                                        | with the account                                                                                                            |
| Heart rate and active calories of workouts                                                                   | Apple Health, Health Connect, the Apple Watch app                                                                                              | with the account                                                                                                            |
| Name                                                                                                         | the name the user gives Bite and the profile (`display_name`)                                                                                  | with the account                                                                                                            |
| Email address                                                                                                | an account, which is optional (guests have none)                                                                                               | with the account                                                                                                            |
| User id                                                                                                      | Supabase Auth, guests too                                                                                                                      | with the account                                                                                                            |
| Photos                                                                                                       | of the user's own exercises, of meals for Bite's estimate, in Bite's chat                                                                      | exercises: with the account; meal estimates: not kept; Bite's chat: 30 days after they were sent, or sooner with their chat |
| Voice messages                                                                                               | Bite's chat                                                                                                                                    | 30 days after they were sent, or sooner with their chat                                                                     |
| Messages to Bite, Bite's notes, own foods and recipes                                                        | written in the app                                                                                                                             | chat: 30 days after the last message (7 days if the user never wrote in it); the rest: with the account                     |
| What each request to the AI used                                                                             | the Edge Functions, for the monthly allowance                                                                                                  | with the account (counted per month)                                                                                        |
| Messages to support: the message, reply address, screenshots, technical details, account id and app language | Contact us and Report a bug                                                                                                                    | not stored: emailed to the support mailbox; a hash of the reply address, the account and the time, two days, for the limits |
| Purchases: the plan bought, its store, period and renewals, and whether the trial was used                   | the App Store and Google Play through RevenueCat ([ADR 0200](adr/0200-take-the-stores-plan-from-revenuecat.md)), under the user id             | with the account, and RevenueCat's customer, deleted with it                                                                |
| Crash reports and JavaScript errors, scrubbed of personal data on the phone and by Sentry's rules            | Sentry ([ADR 0149](adr/0149-report-crashes-and-errors-to-sentry.md))                                                                           | Sentry's retention, not linked to the account                                                                               |

Not collected: location, contacts, advertising or device ids, browsing history, search history
outside the app, push tokens (reminders are local notifications). Nothing
is used for tracking or advertising, and nothing is sold or shared beyond the service providers
that process it for the app (Supabase, Google Vertex AI for Bite, Sentry, Lettermint, Cloudflare,
RevenueCat).

## App Store Connect: App Privacy

**Do you or your third-party partners collect data from this app?** Yes.

For every type below: **Used for** App Functionality only. **Linked to the user** as stated.
**Used for tracking** no.

| Category         | Type                  | Linked |
| ---------------- | --------------------- | ------ |
| Health & Fitness | Health                | yes    |
| Health & Fitness | Fitness               | yes    |
| Contact Info     | Name                  | yes    |
| Contact Info     | Email Address         | yes    |
| Identifiers      | User ID               | yes    |
| Purchases        | Purchases             | yes    |
| User Content     | Photos or Videos      | yes    |
| User Content     | Audio Data            | yes    |
| User Content     | Other User Content    | yes    |
| Usage Data       | Other Usage Data      | yes    |
| Diagnostics      | Crash Data            | no     |
| Diagnostics      | Other Diagnostic Data | no     |

Leave every other type unticked. Purchases is one box in App Store Connect, which its summary then
calls Purchase History, as the privacy manifest's `NSPrivacyCollectedDataTypePurchaseHistory`. The privacy policy URL is
`https://www.benchbite.com/privacy/`, and `/de/privacy/` and `/tr/privacy/` for the German and
Turkish listings.

Purchases and the User ID are not declared for Analytics, though
[RevenueCat asks for it](https://www.revenuecat.com/docs/platform-resources/apple-platform-resources/apple-app-privacy)
for its dashboards: the privacy policy promises no analytics tools, and RevenueCat is used to manage
purchases, not to study them
([ADR 0214](adr/0214-declare-purchase-history-for-the-apps-working-only.md)).

**Contact us and Report a bug** ([ADR 0180](adr/0180-a-contact-form-instead-of-a-phone-number.md),
[ADR 0181](adr/0181-leave-the-support-forms-out-of-the-app-privacy-answers.md)) are left
out of these answers, as Apple's
[optional disclosure](https://developer.apple.com/app-store/app-privacy-details/) allows for
customer service requests. What they send (the message, the reply address, up to three screenshots,
the technical details, and with every message the account id and the app's language) meets all
four of its criteria:

- it is not used for tracking, advertising or marketing, or for anything but answering;
- a person sends it only now and then, by choice, and it is no part of what the app is for;
- the form shows what goes: the reply address, with the line that the message goes with the
  account and the app's language under it, the screenshots, and the technical details, which can
  be left out;
- the person sends it each time with the Send button.

The message is not stored: it reaches the support mailbox by email, and the database keeps only
what the limits need. Should the forms ever send data on their own, or the messages be used for
more than answering, the types they carry are declared here, with Other Diagnostic Data then
linked to the user.

HealthKit has no question of its own here; App Review checks it against guideline 5.1.3: health
data is not used for advertising, not kept in iCloud, and the app says why it reads and writes it
(`NSHealthShareUsageDescription` and `NSHealthUpdateUsageDescription` in `app.json`).

## Google Play Console: Data safety

- **Does your app collect or share any of the required user data types?** Yes.
- **Is all of the user data collected by your app encrypted in transit?** Yes (HTTPS only).
- **Do you provide a way for users to request that their data is deleted?** Yes: in the app
  (Settings → Account → Delete account) and on `https://www.benchbite.com/delete-account/`.
- **Shared:** none. The service providers above process data for the app, which Play does not
  count as sharing.

Each type is **collected**, **not processed ephemerally**, for **App functionality**:

| Category                 | Type                         | Required or optional                                        |
| ------------------------ | ---------------------------- | ----------------------------------------------------------- |
| Personal info            | Name                         | optional                                                    |
| Personal info            | Email address                | optional (an account, or a support message's reply address) |
| Personal info            | User IDs                     | required                                                    |
| Health and fitness       | Health info                  | required (the targets)                                      |
| Health and fitness       | Fitness info                 | required                                                    |
| Photos and videos        | Photos                       | optional                                                    |
| Audio                    | Voice or sound recordings    | optional                                                    |
| App activity             | Other user-generated content | optional                                                    |
| App activity             | Other actions                | optional (Bite's use, for its allowance)                    |
| Financial info           | Purchase history             | optional (premium)                                          |
| App info and performance | Crash logs                   | optional (only when the app crashes)                        |
| App info and performance | Diagnostics                  | optional                                                    |

Play has no exemption like Apple's for customer service requests. Contact us and Report a bug send
nothing beyond these types, all of them optional: the reply address, the message, screenshots, the
technical details, and the user id and app language that go with every message.

## Google Play Console: Health apps and Health Connect

- **Health apps declaration:** Fitness and exercise (workout tracking), Nutrition and weight
  management. Not a medical device, no medical advice.
- **Health Connect permissions,** the eight in `app.json`, each with its reason:

| Permission                     | Why                                                                     |
| ------------------------------ | ----------------------------------------------------------------------- |
| `READ_HEART_RATE`              | shows how hard a workout was                                            |
| `READ_ACTIVE_CALORIES_BURNED`  | shows a workout's active calories                                       |
| `READ_WEIGHT`                  | keeps the weight and its progress up to date                            |
| `READ_BODY_FAT`                | keeps the body fat and its progress up to date                          |
| `READ_STEPS`                   | shows the day's steps                                                   |
| `READ_EXERCISE`                | shows workouts other apps recorded, and saves one a watch recorded once |
| `WRITE_EXERCISE`               | saves a finished workout to Health Connect, when the user turns it on   |
| `WRITE_ACTIVE_CALORIES_BURNED` | saves that workout's active calories with it                            |

Health Connect data is used only for these features, never for advertising, and not passed on
except to the service providers above, as Health Connect's policy allows.

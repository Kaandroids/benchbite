# 0203. Buy and restore premium in the app

- **Status:** Accepted, amended by ADR-0233
- **Date:** 2026-12-07

## Context

The plans sheet (#411) showed the plans with an inactive purchase button, and Restore said that
purchases open soon. RevenueCat's SDK now knows the signed-in user and reads the store's prices
(ADR 0201), and its webhook writes the plan once a store reports a purchase (ADR 0200), which can
take from seconds to a minute or more.

The store decides at the purchase whether the trial is given: Apple gives a subscription group's
introductory offer once per Apple ID, whichever Benchbite account buys. The server keeps its own
record of trials per account (ADR 0183). A purchase can also wait for someone's approval, as with
Ask to Buy in Family Sharing or a bank's check, and the user can leave the store's sheet.

## Decision

- **The purchase button buys the chosen package** for the signed-in account, after RevenueCat is
  set to that user; it never buys as anyone else. While the store confirms, the plans and the sheet
  stay as they are and the button shows a spinner.
- **After a purchase, a welcome to premium**: until when the trial or the period runs, the price
  after the trial, what premium adds, and a way to Bite. The app loads the plan again a few times
  over the next minute and a half, until the webhook has written it. A paid user changing plan gets
  no welcome; the sheet closes.
- **A purchase the user left shows nothing.** One that failed says so, and that nothing was
  charged. One waiting for approval says that premium starts once it is approved.
- **Nothing is sold without the store's prices.** When they cannot be read, the sheet says so and
  offers to read them again, instead of the planned prices it shows where purchases are off.
- **The trial is offered only when the store would give it**: the server says the account has not
  had it, and the store does not say its account had it. Otherwise the sheet offers premium from
  today, and says why. When the store cannot tell, the trial is offered: Apple's payment sheet
  shows the real price before anything is charged, and hiding it would keep the trial from new
  users who are owed it.
- **Restoring moves a subscription to the account that restores it**: RevenueCat's default, so a
  subscription bought on another Benchbite account with the same Apple ID leaves that account,
  whose plan the webhook ends (ADR 0200). A guest is asked for an account first, as for buying
  (ADR 0078). Restore says whether premium is back, nothing was found, or the store could not be
  asked.
- **Terms of use** are linked beside Restore and the privacy policy on the plans sheet, as the
  stores ask with a subscription.

## Alternatives considered

- **Closing the sheet after a purchase:** quieter, but the user would not see that it went through
  while the webhook writes the plan, and would not learn when the trial ends.
- **Keeping a restored subscription with the account that bought it:** RevenueCat can refuse a
  restore to another account, but the user would then have to remember which account paid, and an
  Apple ID would leave its subscription out of reach.
- **Trusting only the server's record of the trial:** a second account on the same Apple ID would
  be offered a free week, and Apple would charge at once.
- **Selling at the planned prices when the store cannot be read:** the price shown could differ
  from the one charged.

## Consequences

- The transfer behaviour is a setting of RevenueCat's project, which must stay on its default,
  "Transfer to new App User ID".
- The welcome shows premium from RevenueCat's answer, a little before the server's plan follows.
- Android shows the plans as before, with purchases that open soon, until Google Play is set up.

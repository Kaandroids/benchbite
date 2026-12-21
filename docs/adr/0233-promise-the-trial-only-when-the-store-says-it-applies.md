# 0233. Promise the trial only when the store says it applies

- **Status:** Accepted
- **Date:** 2026-12-21

## Context

ADR 0203 offered the free trial whenever the store could not tell whether its account had had it,
as Apple's payment sheet shows the real price before anything is charged. App Review (guideline
3.1.2) asks that a subscription's terms be clear before the purchase: the premium page then said
"Try 7 days free" and the plans sheet "Nothing due today" to a user the store might charge at once.
The premium page also went by the server's record of the trial alone, while the plans sheet asked
the store too.

## Decision

- **The trial is promised only when the store says it applies**: the server's record says the user
  has not had it, and the store answers that the trial is given. When the store says its account had
  it, premium starts today, as before (ADR 0203).
- **When the store cannot tell**, as when it cannot be asked, answers that it does not know, or has
  not answered yet, nothing is promised and nothing is ruled out: the page's button says "Get
  premium", its line names the prices and that the store shows whether a free week applies, and the
  plans sheet shows the terms without a trial. The store's own sheet still gives the trial to whom it
  is owed.
- **The premium page and the plans sheet decide alike**, from the same status of the trial.
- **Where purchases are off**, as on Android for now, nothing is bought, so the server's record
  stands alone.
- **The price line names the yearly price billed first**, the price a month after it in brackets,
  and where to cancel, in the store of the platform.

This amends ADR 0203, whose trial rule it replaces for the case the store cannot tell.

## Alternatives considered

- **Keeping the trial on when the store cannot tell (ADR 0203):** kinder to new users, but it
  promises what the store may not give, which is what App Review objected to.
- **Hiding the purchase until the store can tell:** nothing could be bought while the store's answer
  on the trial is missing, though the store itself decides it at the purchase.
- **Treating "does not know" as eligible and only a failed call as unknown:** RevenueCat answers
  "unknown" when it cannot work the eligibility out, which is the same lack of an answer.

## Consequences

- A new user whose store cannot be asked sees "Get premium" and learns of the free week only in the
  store's sheet, which may cost some trials.
- The page's button can change from "Get premium" to "Try 7 days free" once the store answers, a
  moment after the page opens.
- On Android, RevenueCat always answers that it does not know whether the trial applies, so every
  Android user would be unknown here. Android needs another source of trial eligibility, such as
  Google Play's offers, before its purchases are turned on (#909, #910).

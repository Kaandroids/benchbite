# 0200. Take the stores' plan from RevenueCat

- **Status:** Accepted
- **Date:** 2026-12-07

## Context

Premium is sold as subscriptions in the App Store, and later in Google Play (ADR 0078), and
purchases go through RevenueCat (#434). The database already decides what a user may do from
`subscriptions` (`plan_of()`), which has only been written by hand so far. ADR 0183 asks for a
lasting record of every trial, written when a trial is reported, so that the trial is offered once
per account.

RevenueCat reports every purchase, renewal, cancellation, refund and transfer to a webhook. It
sends each event at least once, may send it again, does not promise their order, and retries a
failed delivery five times over about an hour and a half. Its REST API gives a customer as they
stand now, with the period of each entitlement.

Apple's App Review buys in the sandbox, against the production backend.

## Decision

- **A `revenuecat-webhook` Edge Function** receives RevenueCat's events. It accepts only the
  Authorization header set in RevenueCat's dashboard, compared in constant time; the platform's JWT
  check is off, as RevenueCat has no user's JWT.
- **It reads the customer from RevenueCat on every event**, with the project's secret API key, and
  writes the plan that the `premium` entitlement gives: the trial while the store's period is one,
  premium otherwise, from the latest purchase until the entitlement expires, or the store's grace
  for a failed renewal ends, whichever is later. An entitlement that has expired ends the plan; for
  a customer without one, `end_store_plan()` ends a plan from the store now. Premium granted in
  RevenueCat's dashboard writes nothing; plans by hand are given with `give_plan()`. Out-of-order
  and repeated events then write the same thing, and no event needs to be stored.
- **The accounts of an event** are the Supabase user ids among its customer's ids, and for a
  transfer both sides. The app identifies RevenueCat's customers by the Supabase user id; other
  ids, such as RevenueCat's anonymous ones, are left alone, and so are guests, who cannot buy
  (ADR 0078).
- **Postgres writes the plan**: `apply_store_plan()`, `end_store_plan()` and `record_trial()`, for
  the service role only. A plan given by hand that lasts longer than the store's is kept, so that
  a purchase or its end does not shorten it, as for App Review's account.
- **Trials are kept in `trials`** (ADR 0183): one row per store trial, known by the store's original
  transaction, written from the event that reports it, which is a fact that does not change with
  order. A trial given by hand is kept too, and the migration counts every subscription there was
  as a trial had. `plan_summary().had_trial` is true once `trials` keeps one, or once the account
  had any plan: a period of premium, bought or given by hand, uses up the trial too. No client
  reads or writes the table; the data export includes it.
- **Sandbox purchases count**, in production too, so that App Review gets premium when it buys.
  They cost nothing, and only TestFlight testers and App Review can make them. RevenueCat's Test
  Store gives no plan (ADR 0202).
- **A failure answers 500**, so that RevenueCat sends the event again.

## Alternatives considered

- **Trusting each event's payload:** no API key and no call per event, but events would have to be
  ordered by their timestamps and stored to be applied once, and an event lost while the webhook
  was off could not be put right by the next one.
- **Ignoring sandbox purchases in production:** testers could not get premium by buying, but App
  Review's purchase would give nothing, which risks a rejection.
- **Checking an HMAC signature:** a header set in the dashboard is what RevenueCat documents for
  every project; over HTTPS it keeps out anyone who does not have it.
- **Letting the app write the plan after a purchase:** the app cannot be trusted with its own plan,
  and renewals and refunds happen while it is closed.

## Consequences

- Two events of one user handled at the same moment can write in the opposite order to their
  reads of RevenueCat, so an older state can be written last. It ends with that period at the
  latest: a refunded user may keep premium until the period they paid for would have ended. This
  is accepted as rare; reading the customer again after writing would only narrow it.

- The function needs two secrets, `REVENUECAT_WEBHOOK_AUTHORIZATION` and `REVENUECAT_SECRET_KEY`,
  set by hand (docs/deployment.md). Until they are set it answers 500, and RevenueCat retries.
- Each event costs one call to RevenueCat's API per account it names.
- A plan can lag the store by as long as RevenueCat takes to report, an hour at most for an
  expiration; the hour of grace in `plan_of()` covers renewals in between.
- The app's purchases (#434) must log in to RevenueCat with the Supabase user id before buying, or
  the webhook finds no account.

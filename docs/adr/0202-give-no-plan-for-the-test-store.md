# 0202. Give no plan for RevenueCat's Test Store

- **Status:** Accepted
- **Date:** 2026-12-07

## Context

The RevenueCat webhook writes the plan that the `premium` entitlement gives (ADR 0200), whatever
store the entitlement comes from. RevenueCat's Test Store buys without a store and costs nothing;
the development build buys there with the Test Store key (ADR 0201). Its products are attached to
`premium` so that the development build shows prices and can buy. Anyone who had the key could then
buy premium for free with their own Benchbite user id, and the webhook would give them premium in
production. The app keeps the key out of the release build, but a key can still leak, as from a
development build.

RevenueCat's API names the store of each of a customer's subscriptions (`app_store`, `play_store`,
`promotional` and others); its entitlements name none.

## Decision

- **Only the App Store and Google Play give a plan.** A subscription from any other store, the Test
  Store among them, or one that names no store, is passed over.
- **An entitlement from another store gives the plan of a subscription from those two**, if the
  user has one, or else the free plan.
- **Sandbox purchases still count** (ADR 0200), as they are made in the App Store's sandbox, which
  only TestFlight testers and App Review reach.
- Premium granted in RevenueCat's dashboard stays as ADR 0200 has it.

## Alternatives considered

- **Leaving the Test Store's products out of `premium`:** a setting in the dashboard that anyone
  could change back, and the development build could not try a purchase end to end.
- **Passing over only the Test Store:** a store RevenueCat adds later, or one the project connects
  by mistake, would give premium unchecked.
- **A RevenueCat project of its own for development:** the safest split, but a second project to
  keep in step, for a key that the app already keeps out of the release.

## Consequences

- A Test Store purchase in development writes the free plan for that user in the database the
  webhook writes to, production's; the local stack gets no webhook either way.
- Selling through another store, as RevenueCat's own billing, needs its name added to the webhook, to the stores that give a plan and to those that keep a trial.
- A subscription whose store RevenueCat stops naming would give no plan; the tests keep the names
  RevenueCat documents.

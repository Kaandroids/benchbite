# 0183. One trial per account, in every channel

- **Status:** Accepted
- **Date:** 2026-11-30

## Context

ADR 0078 gives premium a seven-day trial, run by the stores as an introductory offer, and the terms
say each account can try premium once (§ 6 (2)). Today only the app holds to it: `plan_summary`
says `had_trial` once a `subscriptions` row exists, and the app then stops offering the trial
(#678). That row is one per user and is replaced as the plan changes, so it is no lasting record
that a trial was had.

The stores decide who may start an introductory offer, per store account (Apple ID, Google
account) and not per Benchbite account: a second Benchbite account with the same Apple ID gets no
second trial, but the same Benchbite account with another Apple ID can get one. The app cannot
stop a store from starting one; it can only choose what it offers.

Benchbite will also be sold directly, on its website, later. There no store runs the trial:
Benchbite grants it, and nothing but its own rule keeps it to once.

## Decision

- **A trial is once per Benchbite account, whatever the channel:** the App Store, Google Play or
  the website. One had in any channel uses it up in all of them.
- **The database keeps a lasting record** that an account's trial is used up: the account, the
  channel and when it started, written when a trial is reported, whatever the channel, and never
  removed while the account exists. `had_trial` reads that record, not the current subscription.
  The change that adds it fills it from the subscriptions there are, each counted as the trial
  used up, so that no account that had a plan is offered the trial again; a plan given by hand
  has no store channel there.
- **Where Benchbite grants the trial, the server enforces it:** a trial on the website is refused
  to an account that has had one, and needs a payment method, as the stores' do.
- **In the stores, the app offers the trial only when both allow it:** the account has had no
  trial, and the store says the store account may start one. A trial a store starts anyway, for an
  account that had one, is honoured: the person gave a payment method and was promised free days
  by the store, and refusing premium during them would charge them for nothing. It costs at most
  one trial's AI budget.
- **The terms say the same** (§ 6 (2)): the trial is offered once per account; in the App Store and
  Google Play, also once per store account, as their rules say.

This amends ADR 0078 and ADR 0083.

## Alternatives considered

- **Once per store account, as the stores do, and nothing on the server:** the least work, but it
  leaves the website without any rule, and the terms' "once per account" would not hold.
- **Refusing premium during a store trial for an account that had one:** the rule held strictly,
  but the person pays nothing for days in which they get nothing, and is charged when they end.
- **Keeping `had_trial` on the current subscription:** no new table, but the record goes when the
  row changes, and the app would offer the trial again.

## Consequences

- The record and the store check are built with the purchases (#434); the website's trial with
  direct sales.
- The terms' § 6 (2) changes with this decision, before they are published (#48).
- A person can still get a second store trial with a second store account, at the cost of one
  trial's AI budget. Offering such an account store products without a trial would close it (#777).
- When a second store trial that was honoured ends, the person chooses again what stays (ADR
  0083), as after any premium: a new choice no longer always comes with a paid period. It is
  accepted for how rarely it can happen.

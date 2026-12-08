# 0208. What an assistant reads

- **Status:** Accepted, amended by ADR-0211
- **Date:** 2026-12-08

## Context

An assistant's token has the role `assistant`, which started with no rights (ADR 0207). The
connector's read tools are Bite's (#292): the user's training, plan and records, meals and the
day's targets, weight, and the food and exercise libraries. They read through the Data API with the
token they are given, so the role needs the tables and functions behind them, and only the user's
own rows of them.

Two things stood in the way. Functions written in SQL that run as the caller, such as the food
search, resolve `auth.uid()` and the `extensions` schema as the caller, and only the owner of those
schemas, not the `postgres` role migrations run as, can grant their use. And computing the targets
as the caller reads the whole profile: year of birth, sex, height, a pregnancy.

## Decision

- **`assistant` is a member of `anon`.** It gets what anyone may read without signing in, the food
  and exercise libraries, and with it the use of `auth` and `extensions`. This adds nothing the open
  internet does not have, and anything granted to `anon` later is public by design. The one policy
  for `anon` that looks at the user, on `exercises`, also gives the user's own exercises, as it
  filters by `auth.uid()`.
- **It is granted the read tools' functions and tables one by one**: the days of the plan, of
  training and of eating, with each day's targets, the records, the food search and favourites, and
  the user's meals, foods, recipes, workouts, logged sets and weight. Nothing to write, change or
  delete.
- **Each of those tables' policies for reading names `assistant` beside `authenticated`**, so it
  reads exactly the user's own rows, as the app does. The policies for writing stay the app's.
- **Of the profile, only the units.** The targets come from the days of eating, which compute them
  as the database, not as the caller; `my_nutrition_targets()` and the rest of the profile are not
  granted.
- **A test lists every function the role may call**, so a grant cannot slip in unnoticed, and checks
  that it writes no table and reads no other user's rows.

## Alternatives considered

- **`security definer` wrappers for the connector:** the same reads written twice, each wrapper
  filtering by the user itself, as row level security would no longer apply to its owner.
- **The whole profile, for `my_nutrition_targets()`:** the year of birth, sex and a pregnancy to an
  assistant's provider, for a number the days of eating already give.
- **Membership of `authenticated`:** every right the app has, writes included, which ADR 0207 exists
  to keep from an assistant.

## Consequences

- A read tool that needs another table or function needs its grant here, and its policy for reading
  needs the role; the test names every function and every table whose policy for reading takes the
  role, so a new one fails it until it is listed.
- A policy for reading that is replaced in a later migration has to keep `assistant`, or the
  connector stops seeing those rows.
- If the policy for reading `exercises` ever leaves out `anon`, it has to name `assistant`, or the
  connector loses the library and the user's own exercises; the test checks it.
- Logging, which writes, comes with its own grants (#848).

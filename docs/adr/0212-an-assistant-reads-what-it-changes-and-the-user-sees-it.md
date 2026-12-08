# 0212. An assistant reads what it changes, and the user sees who is connected

- **Status:** Accepted
- **Date:** 2026-12-08

## Context

Tried through the connector on 2026-12-08, every tool worked, but two could not be checked or
undone: `log_weight` replaces today's weight and `set_targets` all four targets, and nothing read
what they replace. `get_week_summary` gives only calories and protein, so an assistant could not
keep carbs and fat as they were, nor tell the user's own targets from the app's (#887). Bite
proposed new recipes, and the assistant saved them (ADR 0211), but neither could change one the
user has (#875). And a user could see the assistants they connected only in the assistant, not in
Benchbite, which holds the health data they read (#849).

## Decision

- **Three shared read tools,** for Bite and an assistant alike (ADR 0211):
  - `get_weight`: the weights of up to 31 days, in the unit the user weighs in, and the goal with its
    target weight and pace.
  - `get_targets`: today's four targets, whether they are the user's own, and what the app
    calculates them from: the goal, the pace chosen and the activity level. Not the year of birth,
    height or sex, which the calculation takes too, nor what gives them away: the calorie floor is
    the sex's, and the pace the targets are held to drops to none with a pregnancy. The assistant
    explains the targets by the goal, and the app keeps the arithmetic (decided on 2026-12-08); a
    target under the floor is refused with its reason, as before. `nutrition_targets_basis()` gives
    them as definer, as the profile is not the assistant's to read (ADR 0208).
  - `get_recipe`: a recipe by its ref, its ingredients with their grams and calories, and a serving.
- **A recipe the user has can be changed:** its name, servings, their unit and its ingredients, a
  change naming the whole recipe, as a workout's does. A new kind of proposal, `recipe_change`,
  checked by `checked_coach_change()`: one of the user's recipes in use, named apart from their
  others. Bite proposes it on a card that shows each change as it was and will be
  (`propose_recipe_change`, mock-up approved on 2026-12-08); an assistant makes it at once
  (`change_recipe`), giving only what changes. Both go through `save_recipe()`, as the app saves
  one, so meals logged with the recipe before keep their values. Undoing saves the recipe as it was.
- **Neither deletes a recipe** (decided on 2026-12-08), as neither deletes a workout (ADR 0210); the
  user does in the app.
- **Settings list the connected assistants,** under Privacy, for accounts: each by its name and first
  letter, not its logo, which any client registers at an address of its own that the app would load
  as the user, with the day it was connected, and a Disconnect that asks first and revokes its grant, its
  sessions and its refresh tokens (`auth.oauth.listGrants()`, `revokeGrant()`). An access token it
  holds already works until it expires, within the hour, as the API checks only its signature; the
  sheet says so rather than check the session on every call (decided on 2026-12-09). What it logged
  stays. Without one connected, the card links a page on the website on how to connect, or premium.
  The premium comparison names the assistants among premium's features.

## Alternatives considered

- **Granting the assistant the profile's columns and `calculated_nutrition_targets()`:** it would
  read the year of birth, which ADR 0208 keeps from it, to redo arithmetic the app does.
- **A delete tool for recipes, as for meals:** a recipe is kept and reused like a workout, and
  deleting one is rare; the app asks before it.
- **`save_recipe` taking an id to change a recipe:** the assistant would have to give the whole
  recipe each time, ingredients it does not change included; `change_recipe` keeps what it does not
  name.
- **Listing the grants from the database:** they live in Supabase Auth, whose API lists and revokes
  them for the signed-in user; reading its tables would tie the app to its schema.

## Consequences

- An assistant reads before it replaces, and the server instructions say so.
- `recipe_change` is a card for builds that list it (`cards`, ADR 0211); older builds get no such
  tool.
- The connected assistants list depends on Supabase's OAuth server API, which is in beta.

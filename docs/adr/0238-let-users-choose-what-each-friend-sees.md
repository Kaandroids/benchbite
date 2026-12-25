# 0238. Let users choose what each friend sees

- **Status:** Accepted
- **Date:** 2026-12-27

## Context

Friends (ADR 0237) connect two accounts but show nothing of each other yet. Users want to share
their progress, and some want to show more to one friend, such as one who helps them train (#966).
What they share is health data, so it needs explicit consent of its own under GDPR Art. 9 (#975).
The approved mock-up (screens 8, 11 and 14 to 16, 16b and 16c) shares scopes, with a default for
all friends and exceptions for single friends.

## Decision

- **Scopes:** `workouts` (exercises, sets, time, heart rate), `records` (records and the streak),
  `body` (weight and measurements), `meals` (the whole meal log and water), `meal_nutrition` (their
  calories and macros, which go only with the meals) and `targets`.
- **Two layers:** a default for all friends, and exceptions for one friend that share more or
  less. Only differences are stored: an exception that says what the default says is removed, so
  a friend without an exception follows the default as it changes. Everything starts off.
- **A shared scope shows its past too,** not only what comes after it was turned on; the sharing
  screens say so.
- **One function decides:** `shares(owner, viewer, scope)` is true only when the two are friends,
  the owner's consent to share with friends holds, their consent to process health data at all
  holds (ADR 0144), and the owner shares the scope with that friend. Friends' data is read only
  through functions that ask it (the friend's profile, #966; the feed, #967), never through policies
  on the data's own tables, which stay each user's own.
- **The consent to share health data with friends** is recorded as the other consents are, with
  the version of its text, and withdrawals beside it. Nothing can be turned on before it, and
  withdrawing it turns the default and every exception off at once; friends stay friends.
  Withdrawing the consent to process health data at all ends it the same way, as it rests on that
  consent, so giving that consent again shares nothing until the user turns it on again. A new
  version of the text asks again, and ends the sharing of the old one the same way: while the user
  has not agreed, nothing is shown as shared, and agreeing turns nothing on by itself. The version is a function, as for the assistant consent
  (ADR 0217); the text is reviewed by the lawyer before Friends ships (#972).
- **A friendship that ends takes its exceptions with it,** both ways, so a friend added again
  starts from the default.
- **Benchbite has no coach role.** A friend who helps someone train or eat is a friend like any
  other, who sees what that user shares; whatever the two arrange is between them, outside the
  app, and Benchbite offers no coaching service of its own.
- **Everything here is free,** and the settings and consents go into the export.

## Alternatives considered

- **Policies on the data's tables** (`workout_logs`, `meal_entries`, …) that call `shares()`: friends
  could query the tables directly, but every table, column and future change would have to keep
  the scopes right, and columns outside a scope (notes, targets inside meals) would leak. Functions
  that return exactly what a screen shows keep the surface small.
- **Only per-friend settings:** simpler, but sharing with ten friends would mean ten settings, and
  a new friend would see nothing until set up.
- **Showing only what comes after a scope is turned on:** more private, but every exception and the
  default would need a time per scope, and a friend's profile would start empty.
- **Marking single meals as shared:** more control, but a new step in logging every meal.

## Consequences

- The friend's profile and the feed build on `shares()` and `shared_scopes()`.
- Turning a scope on shows its whole past to the friends it is shared with, which the user is told.
- The consent's text and version change together, as the assistant consent's do.

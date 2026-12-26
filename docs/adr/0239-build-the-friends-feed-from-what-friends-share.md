# 0239. Build the friends feed from what friends share

- **Status:** Accepted
- **Date:** 2026-12-29

## Context

Friends see each other's profile (#966), but there is no place where their activity shows up
(#967). The approved mock-up shows a feed of friends' finished workouts and meals with water, with
a high five on each entry and no comments, and a card on Today that counts what is new (screens 1
to 6). What friends may see is decided by `shares()` (ADR 0238).

## Decision

- **The feed is worked out when read, not stored.** `friend_entries(user)` builds the entries from
  the friends' own data, each only while the friend shares its scope: a finished workout (time,
  sets, weight lifted) while workouts are shared, and the meals of a day, one entry for each meal
  with the day's water, while meals are shared, with calories only with `meal_nutrition`. Nothing
  is copied into a feed table, so turning a scope off, removing or blocking a friend, or deleting
  a log takes the entry away at once, and the past shows too, as ADR 0238 decides.
- **An entry is known by a key:** `workout:<log id>`, or `meals:<day>:<meal>` of its owner.
- **`friends_feed(before_at, before_key, page_size)`** returns a page, the newest first, after the
  last entry shown, known by its time and key so that entries of the same time are not skipped,
  with each entry's friend and high fives; at most 50 entries a page.
- **High fives are the only reaction,** and there are no comments, so there is no text of other
  users to moderate. A high five needs an entry the giver may see at that moment (BB079); it can be
  taken back; the owner sees who gave it. Ending a friendship takes the high fives between the two.
- **What is new is counted from when the user last looked** (`feed_seen`), which the Friends screen
  sets, by when each entry reached the server: a workout log now keeps its arrival (`created_at`),
  as a watch may send it long after it ended. Before the first look, the last week is new, not a
  friend's whole past. `feed_summary(today)` gives the card on Today: the count, the friends who trained today,
  the latest entry and the requests waiting. There are no push notifications in this version.
- **Records and streak milestones come later** (#983): they need the records worked out for
  another user.

## Alternatives considered

- **A stored feed, written as friends log:** faster to read, but every change to sharing,
  friendships or logs would have to rewrite it, and a missed case would show what is no longer
  shared.
- **Reactions with several emojis, or comments:** more expression, but comments need moderation,
  and the mock-up chose one high five.
- **One entry for each food logged:** closer to the log, but a day of meals would flood the feed.

## Consequences

- Reading the feed works through the friends' data each time; with a few friends that is cheap,
  and the indexes on `workout_logs` and `meal_entries` by user serve it. A stored feed can come if
  it grows slow.
- A new kind of entry is a new branch of `friend_entries`, with its key.

# 0237. Add friends by code or link only

- **Status:** Accepted
- **Date:** 2026-12-26

## Context

Friends (milestone Friends) let users share their progress with each other, free for everyone with
an account (#821). The approved mock-up adds friends by a code or a link the user shares, never by
searching for a username, so that strangers cannot find anyone. A friend accepts or declines, and
a user can remove a friend or block a user (screens 7 to 10, 7b, 7f and 12).

## Decision

- **Each user with an account has one friend code,** 8 characters as `7Q4F-K2MX`, from 32 letters
  and digits that are not mistaken for each other (no 0, 1, I or O): about 10^12 codes. It is made
  the first time it is asked for, once the user has a username (#973), and can be renewed, which
  makes the old code and its link find no one. Friends and requests stay.
- **Whoever enters the code sends a request;** the owner accepts or declines it, and the sender can
  cancel it. A request to someone who asked the caller first makes them friends at once.
- **A friendship is two rows, one for each side,** so each user's friends are their own rows, and
  removing a friend ends it for both. Neither is told of a decline, a removal or a block.
- **Blocking ends the friendship and the requests between the two,** and while it lasts neither
  can send the other a request. A code of someone either blocked is refused as an unknown code,
  so a block is not told.
- **Clients change and read nothing directly.** The tables have row level security without
  policies and no grants; each change is a function that checks the caller, refuses a guest, and
  keeps both sides in step. `friends_overview()` returns what screens 7 and 9 show: friends,
  requests received and sent, with name, username and photo, and the blocked users by name.
- **Anyone the caller knows can be blocked,** also someone who declined them or removed them. The
  list of blocked users shows the name as it was when the block was made, kept with the block, so
  that blocking does not become a way to read the current name of someone whose profile the caller
  may no longer see.
- **Friends, and two users a request stands between, see each other's profile and photo**
  (`can_see_profile`), so a user sees who asks before accepting. What else friends see is #966.
- **Guessing codes is slow:** 20 codes that find no one an hour, and 50 requests a day, are
  allowed per user. A code that finds no one returns `unknown` rather than an error, so that its
  try is kept and not undone with the call; requests are counted as sent even when cancelled or
  declined later.
- **Calls between the same two users do not cross:** a request, an accept and a block lock the
  pair until they end, so a request cannot stand beside a block.
- **Friends are free,** and need an account, as ADR 0236 says of the profile.
- **The data goes with the account and into the export:** codes, requests, friendships and blocks
  are listed in `export_tables()`; the tries of codes are the service's own guard and left out.

## Alternatives considered

- **Search by username:** easier to find friends, but anyone could find and ask anyone, which the
  mock-up rules out; it also needs moderation of who may be found.
- **One row per friendship** (`least`, `greatest`): fewer rows, but every query and policy needs
  both orders, and a user's export would hold rows that name them second.
- **Client writes under policies:** simpler code, but accepting must remove a request and add two
  rows at once, and blocking touches three tables, which belong in functions (CLAUDE.md).
- **Codes made from the name,** as `KAAN-7Q4F`: friendlier, but they tell the name to whoever sees
  the code, and fewer codes are left to guess.

## Consequences

- #966 can open shared data to friends with a check of `friendships`, and #967 can list their
  entries from the same rows.
- Codes travel outside the app; renewing one is the way to stop a code that spread too far.
- A block is invisible to the blocked user, who gets the answer of a wrong code.

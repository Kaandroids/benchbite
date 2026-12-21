# 0235. Ask for new health reads by cards on Android only

- **Status:** Accepted
- **Date:** 2026-12-21

## Context

A kind read from the phone's health store that came after a user connected it, such as weight,
steps, other apps' workouts or body fat and waist, is asked for once by a card on Today, History or
Progress (ADR 0100, 0103, 0106, 0224). The card's round button leads straight to the system's
request, and a small badge on its corner says Not now. ADR 0219 took Not now off the sheets before
the permissions and kept it on these cards for the time being, as on iPhone only users who
connected Apple Health before a kind was read see them.

That no longer holds: 1.0.0, now in App Review, does not read body fat and waist yet, so every
iPhone that connects in 1.0.0 would be shown a card with Not now beside a way to Apple Health's own
request after the next update. App Review rejects exactly that under guideline
5.1.1(iv) (#949).

## Decision

- **On iPhone the cards are not shown.** A kind not asked for yet stays unread there, and nothing
  on Today, History or Progress asks for it.
- **On Android the cards stay as they are, Not now included.** They also follow a kind left off in
  Health Connect's own dialog (ADR 0219). Guideline 5.1.1(iv) is Apple's; Google Play has no such
  rule for these cards.
- **An iPhone user gets a new kind by connecting again.** Disconnecting and connecting in the
  settings shows the consent sheet with Continue alone (ADR 0219), records the consent of the
  current text, which names every kind read, and asks Apple Health for all of them at once; Apple
  shows only those not asked yet. Nothing in the app points there for now.
- This supersedes the part of ADR 0219 that kept the cards' Not now.

## Alternatives considered

- **Cards with Continue alone on iPhone.** Passes 5.1.1(iv), but a card that cannot be put away
  stays on Today until the user gives in, and it would need a design of its own.
- **Ask Apple Health for every kind again at launch, or when the app comes to the front.** No
  custom message precedes the request then, but the system's sheet would appear unasked, and
  reading a kind the recorded consent's text did not name would want a new consent first.
- **Open the consent sheet in place of the disconnect sheet while a kind is not asked yet.** No new
  screen, but the connected row would stop doing what it says; left as a question for later.

## Consequences

- No screen on iPhone shows Not now before Apple Health's request.
- An iPhone user who connected before a kind was read does not see it until they connect again,
  and nothing tells them so. Disconnecting turns saving workouts to Apple Health off too (ADR
  0105), to be turned on again.
- Each new kind read later reaches iPhones that connected before it only this way, until a way to
  ask for it on iPhone is designed.

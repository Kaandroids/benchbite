# 0196. Read an answer that broke off from the thread

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

Bite's answer comes to the app as a stream (ADR 0052). A user who sends a meal photo and leaves the app while Bite answers loses the stream: iOS suspends the app and breaks its connection. coach-chat does not notice, finishes the answer and keeps it with its meal card, but the app comes back to a failed stream and says Bite could not answer. Try again sends the same message again, and Bite, seeing its card in the thread, points to a card the app does not show (#824). The model calls succeed, so none of this shows in `ai_usage` (ADR 0195).

## Decision

- **The chat reads the thread again** when an answer broke off: its connection failed once the answer began, it closed before its end, or the request failed while the app was in the background. A refusal with a status is no such case.
- **The answer kept is the one to the question sent** when the thread's last question was kept after it was sent, with two seconds of slack for the phone's clock, and has its text, number of photos and voice message. Bite's message after it takes the place of what came of the answer, without a failure.
- **An answer still being written is waited for:** the thread is read every 3 seconds, at most 20 times, while Bite still seems to think. The question kept without an answer, two failed reads, or a stop end the wait; with no answer the failure stays as before.
- **Each answer that broke off is reported to Sentry** as a warning, with whether the app went to the background and whether the answer was found, and nothing of the message.

## Alternatives considered

- **Keeping the connection alive in the background:** iOS gives an app about 30 seconds more with a background task, which needs a native module of our own and a new build, and an answer can take longer. It may follow, beside this.
- **An id per message, so that the function gives the kept answer to a message sent again:** needs the function and the database to change, and still a way for the app to show it; it may follow for Try again.
- **Showing the failure and reading the thread only when the chat opens again:** what happens now when the chat is left; within the chat the user is told Bite could not answer, which is not true.

## Consequences

- An answer that came while the app was away is shown when it comes back, with its cards, as when the chat is opened again.
- A stream that breaks off for another reason, as a function that stopped, is waited for up to a minute before the failure shows.
- How often answers break off, and how often in the background, can be read in Sentry.

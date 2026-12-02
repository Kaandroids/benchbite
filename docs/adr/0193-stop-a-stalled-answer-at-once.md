# 0193. Stop a stalled answer at once

- **Status:** Accepted
- **Date:** 2026-12-02

## Context

The app stops Bite's answer by closing its request and by `stop_coach_request()`, which the function reads at most once a second as the answer comes (ADR 0057). It read it only when a part of the answer came. When the model sends nothing, as when it stalls, the function waited until its limit ran out, 45 s for the first part, or more with the one retry (ADR 0189), and held the user's one place for a call meanwhile (ADR 0056). Leaving a chat stops its answer; a message sent in another chat was then refused as one at a time, "Bite is still on your last message", and was sent again only after the user's own stop, once.

## Decision

- **A stop aborts the model's request:** `LanguageModel.stream()` takes an `AbortSignal`, and what it waits for ends at once with a model error that is not retryable. The function looks for a stop every second also while the model is silent, and a stop found aborts the request, so that the call is recorded and the place given up within about a second.
- **A question stopped after it reached the model stays,** as with any stop before an answer came.
- **Leaving a chat counts as a stop in the app,** as the answer is stopped then. A message refused as one at a time within 8 s of a stop in any chat is sent again up to three times, every 1.5 s.

## Alternatives considered

- **Shorter limits on the model's wait alone:** the place goes sooner, but an answer that is slow rather than stalled would fail more often, and a stop would still wait.
- **The new message taking the place over on the server:** no retries in the app, but the function would need to know the earlier request, and stop another worker's answer.

## Consequences

- A message sent after leaving an answering chat is answered once the place is free, mostly within the first retry.
- What the stopped call used is not known, so it is counted at its most, as any stall is.
- This amends ADR 0057.

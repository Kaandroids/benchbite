# 0189. Limit how long a model's answer may take

- **Status:** Accepted, amended by ADR-0194
- **Date:** 2026-12-01

## Context

At times a round of Bite's answer gets no data from Vertex AI, most often the one after a tool ran.
Nothing limited how long the answer was awaited, so coach-chat waited until the platform ended the
function at its wall clock limit (150 seconds), and the app said "Bite couldn't answer". Ended so,
the call is never recorded, and ADR 0051 takes a call as left behind only after seven minutes: until
then every message was refused with `call_in_progress`, as if Bite answered on another device.

## Decision

- **An answer has a time limit:** a stream must send its first part within 45 seconds, the model's
  reasoning included, and each part after it within 30; an answer that is not streamed must come
  whole within 90. A stream that keeps sending has no limit in all, as its parts are bounded by the
  answer's tokens. Past
  that its request is aborted and it fails as stalled: retryable, and counted at its most, as what
  it used is not known. The call is recorded as any failed one, so the user's place is free again
  at once.
- **A round that fails before it gave anything is asked once more,** once a turn and within the
  first minute of its rounds, so that the second try's wait for its first part still fits the
  function's life; a second failure ends the answer as before. The question stays when the failed
  request was billed.
- **A call is taken as left behind after three minutes,** not seven: an Edge Function lives 150
  seconds at most, so an older call was ended with its function. This amends ADR 0051.
- **`call_in_progress` reads as Bite still being on the last message,** which it is far more often
  than another device.

## Alternatives considered

- **A longer wall clock on a paid plan (400 seconds):** a stalled answer would only hold the user
  longer.
- **Asking again from the app:** a second request, and a second wait for the user, where one round
  can be asked again inside the same answer.
- **Another model for the round after a tool:** possible later, once the logs show how often each
  model stalls.

## Consequences

- A round asked again shows in the function's logs as "Bite's answer failed before it began, asked
  once more", with the provider's status, and a stalled one's cost is counted at its most.
- An answer whose reasoning takes longer than 45 seconds before its first word fails; none of
  Bite's tasks reasons that long at its settings.

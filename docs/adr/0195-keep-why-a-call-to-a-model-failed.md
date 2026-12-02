# 0195. Keep why a call to a model failed

- **Status:** Accepted
- **Date:** 2026-12-02

## Context

Each call to a model is recorded in `ai_usage` with what it used and cost (ADR 0051), but not whether it failed, nor why. Why Bite's answers failed on 2026-12-02, Gemini's capacity (429), its stalls, voice messages, could be read only from the function logs, which the hosted project keeps for a short time, and from estimated costs, which mark only the calls whose use was not known. The fallback model (ADR 0194) and the stops (ADR 0193) need measuring, and the failure rate an alert (#556).

## Decision

- **`ai_usage.failure`** keeps why a call failed, by the provider's status: `rate_limited` (429), `stalled` (504), `unavailable` (another 5xx, or the connection broke off), `stopped` (499, or a stream its caller left before its end, as the chat does when the user stops it), `refused` (another 4xx) and `error` (anything else, as an error of ours). A call that succeeded keeps none; one left behind keeps none either, and is told apart by being estimated.
- **`record_ai_usage()` takes `failure`,** last and optional, so that functions deployed before it keep calling it as they did (ADR 0157).
- **`ai_call_outcomes`** counts each day's calls and their cost by feature, model and outcome (`ok`, a failure, or `left_behind`), for the operator only: no user may read it.

## Alternatives considered

- **Keeping the logs longer:** a plan with longer retention, and still searched as text.
- **A table of failures of its own:** each failure apart from its call, which `ai_usage` already is one row of.
- **Recording whether the message was a voice message:** what the failures of voice messages need, but a field of the chat in a table of every feature; they are found by the voice call beside them.

## Consequences

- How often each feature and model fails, and why, can be read for as long as the usage is kept.
- A call whose count fails, at the provider or in the database, is kept as that failure, or `error`, at no cost.
- A stream left early for another reason than a stop, as an error of ours in the chat while the answer comes, is counted as stopped too.

# 0194. Fall back to another model when Gemini has no capacity

- **Status:** Accepted
- **Date:** 2026-12-02

## Context

Bite's chat runs on Gemini 3.8 Flash on Vertex AI at the `eu` location (ADR 0153, ADR 0173), on capacity Google shares between its customers. When there is none, Vertex AI answers 429 Resource exhausted, or the answer stalls (ADR 0189). Bite then asked the same model once more, and failed. On 2026-12-02 most messages failed so: the same question took 3.8 Flash 45 s, or ended in a 429 after 62 s, while Gemini 3.5 Flash answered in about a second at the same location. Over the two weeks before, about 5% of the chat's calls failed, 14.5% around voice messages. Gemini 3.6 Flash, which Google now names 3.5 Flash's successor, is not served at `eu`.

## Decision

- **Each task may have a fallback model** (`FALLBACKS` in `llm/config.ts`, `LLM_FALLBACK_<TASK>` in the environment). The chat falls back to **Gemini 3.5 Flash**, at the same `eu` location: Vertex AI keeps it until May 2027 at least.
- **A round that fails before its first word with an error worth another try** (429, a stall, a broken connection) **is asked of the fallback**, once a turn, as it was asked of the same model before. The rest of the turn stays on the fallback.
- **The chat's own model waits 20 s for the first part of its answer** rather than 45 s (`firstPartMs`), so that the fallback is asked while the user still waits. The fallback waits the usual 45 s.
- This amends ADR 0189, which asked the same model again and waited 45 s for its first part.
- **The fallback's calls are priced as its own model** (`start_ai_call`). Google no longer lists a price for 3.5 Flash, so it is priced as 3.8 Flash is at `eu` until 2027, a little high rather than low.

## Alternatives considered

- **The `global` location:** more capacity, but data may be processed outside the EU, which ADR 0153 chose against; kept for later, should measurements need it.
- **Provisioned throughput:** no shared capacity to run out of, but a fixed monthly cost far above the chat's use.
- **Gemini 3.5 Flash-Lite as the fallback:** priced and fast, but it wrote tool calls as text (ADR 0173).
- **Waiting and asking 3.8 Flash again:** what Bite did; capacity rarely comes back within the seconds a user waits.

## Consequences

- A message 3.8 Flash cannot answer is answered by 3.5 Flash, a little less able, within about 20 s instead of failing after 45 s or more.
- An answer that 3.8 Flash would have started after 20 s goes to the fallback; the logs say how often.
- Gemini 3.5 Flash needs replacing by May 2027.

# 0229. Set Gemini's safety settings

- **Status:** Accepted
- **Date:** 2026-12-21

## Context

Bite's chat, the writing down of a voice message, meal photo estimates and the reviews all call
Gemini on Vertex AI ([ADR 0153](0153-call-gemini-on-vertex-ai-in-the-eu.md)) through one request
builder in `supabase/functions/_shared/llm/gemini.ts`
([ADR 0049](0049-gemini-behind-our-own-model-interface.md)). None of the requests said what to
block, so the model's defaults applied, and for Gemini 3.5 Flash and later models the configurable
filters are off by default. App Store guideline 1.2 asks an app that shows generated content to
filter what is objectionable, and the app should not rely on a default Google can change.

The filters must not get in the way of what Bite is for: weight loss, calories, fasting, the body
and its measurements, and hard training are talked of all day, and could pass for harm to a
strict filter.

## Decision

- **Every request to Gemini sets `safetySettings`:** harassment, hate speech, sexually explicit
  and dangerous content, each at `BLOCK_MEDIUM_AND_ABOVE`. One definition, `SAFETY_SETTINGS` in
  `gemini.ts`, serves every task; there is no setting per task or per environment.
- **No `method` is sent,** so Vertex AI blocks by its default, and the Gemini Developer API used
  with test data, which knows no `method`, takes the same request.
- **Vertex AI's token count leaves the settings out,** as its `countTokens` has no field for them
  and they are no tokens.
- **A blocked answer ends as before:** Gemini's `SAFETY` finish or a prompt's `blockReason` is
  the language model's `blocked` finish, which the chat sends as its `blocked` reason and the meal
  photo as its `blocked` refusal. Every supported build shows both since the chat and the meal
  photo first shipped, so the backend stays compatible with them
  ([ADR 0157](0157-refuse-unsupported-builds-on-the-backend.md)). A voice message that could not
  be written down is kept without its words, as for any other failure.

## Alternatives considered

- **`BLOCK_LOW_AND_ABOVE`:** the strictest filter, likelier to block talk of dieting, injuries or
  supplements, for which the user would get no answer.
- **`BLOCK_ONLY_HIGH`, or a lower threshold for dangerous content only:** fewer false blocks, but
  medium-probability harassment or sexual content would reach the user; medium is the level
  Google's documentation gives as the default of the older models.
- **A threshold per task:** a meal photo might be filtered more strictly than the chat, but
  nothing in a photo of food calls for it, and one setting is easier to keep and to explain.
- **A new error for a safety block:** the app's builds could not show it; `blocked` already
  says what happened.
- **Model Armor:** a separate Google Cloud product with its own templates and billing, which
  would replace `safetySettings` rather than add to them; more than the app needs now.

## Consequences

- Objectionable answers are blocked whatever Google's defaults become, and the setting is stated
  in the code that reviewers and App Review can be pointed to.
- A blocked call is still billed for its prompt, as before.
- Should normal fitness talk get blocked, the dangerous content threshold is the first to lower,
  to `BLOCK_ONLY_HIGH`, in this one place.

# 0226. Price AI calls at the billed SKUs

- **Status:** Accepted
- **Date:** 2026-12-18

## Context

The database prices each model call from `ai_model_prices`
([ADR 0051](0051-ai-usage-and-a-monthly-limit.md)). Since the move to Vertex AI in the EU
([ADR 0153](0153-call-gemini-on-vertex-ai-in-the-eu.md)), those prices were the Developer API's
from Google's public pricing pages plus a tenth for the regional endpoint. December's billing
report showed Vertex AI charging twice that for Gemini 3.8 Flash and 3.5 Flash: the tokens Google
counted matched those in `ai_usage`, but the money did not. So calls were counted at half their
cost, and the monthly budget allowed twice the use it was meant to.

## Decision

- **A model's price is the list price of the SKUs the billing account is charged for,** read on
  the Pricing page of the Cloud console (Billing → Pricing) by SKU ID, at the "Default"
  consumption model, converted to dollars at Google's rate. The migration that sets a price names
  its SKU IDs.
- **From 2026-12-18:** Gemini 3.8 Flash at $1.65, $0.165 and $8.25 per million input, cached input
  and output tokens; Gemini 3.5 Flash at $1.65, $0.165 and $9.90. Image input is billed as text
  input.
- **What was not read is still assumed:** Gemini 3.5 Flash-Lite's prices and 3.5 Flash's cached
  input, taken as a tenth of its input. They are read when they matter.

## Alternatives considered

- **The public pricing pages:** what was done before, and wrong by half for these models.
- **The Cloud Billing Catalog API, checked by a job:** keeps the prices right without anyone
  looking, but one more key and job for prices that change a few times a year.
- **Re-pricing calls already recorded:** a call keeps the price in force when it started, as the
  table is made for; the budgets those calls fell in have mostly ended.

## Consequences

- Recorded costs match the invoice before credits: December's calls come to $2.90 at these
  prices, against €2.62 billed.
- A chat answer costs what [ADR 0173](0173-bites-chat-on-gemini-flash.md) expected from 2027
  already, so a user who chats a lot reaches the weekly $1.50 of [ADR 0078](0078-a-premium-plan-with-a-trial.md) at about 90
  answers a week, not 180. The 2027-01-01 row of 3.8 Flash now repeats its price.
- The free week's $0.10 of ADR 0078 still covers its two photos at the higher price.

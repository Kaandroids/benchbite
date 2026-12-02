-- The price of Gemini 3.5 Flash, which Bite's chat falls back to when Gemini 3.8 Flash has no
-- capacity (#807, ADR 0194). Google's pricing pages no longer list it, as AI Studio has moved on
-- to 3.6 Flash, which Vertex AI does not serve in the EU; Vertex keeps 3.5 Flash until May 2027 at
-- least. It is priced as 3.8 Flash is on Vertex AI in the EU until 2027, its successor's price,
-- so that its calls are counted a little high rather than low.

insert into public.ai_model_prices (model, valid_from, input_usd, cached_input_usd, output_usd)
values ('gemini-3.5-flash', '2026-01-01', 0.825, 0.0825, 4.125);

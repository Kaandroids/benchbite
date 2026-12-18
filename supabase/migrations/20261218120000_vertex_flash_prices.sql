-- What Vertex AI in the EU bills for Gemini 3.8 Flash and Gemini 3.5 Flash, which is twice what the
-- table held. The prices before came from Google's public pricing pages; these are the list prices
-- of the SKUs the billing account was charged, on its Pricing page in the Cloud console, as of
-- 2026-12-18 (in euros there, at Google's rate the dollars below):
--   3.8 Flash Regional Text Input 1C52-4B3A-E3E7, Caching 59CA-8986-F33C, Output 8C46-0EC8-54F9
--   3.5 Flash Regional Text Input E52D-D4C1-42BD, Output B08D-AAA4-D269
-- Image input is billed as text input is. The December invoice matched the calls recorded here
-- once priced at these. 3.5 Flash's cached input is taken as a tenth of its input, as for 3.8.
-- Calls already recorded keep what they were counted at (ADR 0226). The 2027-01-01 row of
-- gemini-3.8-flash now repeats this price, and is kept as it is.

insert into public.ai_model_prices (model, valid_from, input_usd, cached_input_usd, output_usd)
values
  ('gemini-3.8-flash', '2026-12-18', 1.65, 0.165, 8.25),
  ('gemini-3.5-flash', '2026-12-18', 1.65, 0.165, 9.90);

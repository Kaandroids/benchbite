-- A call is taken as left behind after 3 minutes rather than 7 (#796): an Edge Function lives 150
-- seconds at most, so a call older than that was ended with its function, and holding the user's
-- place 7 minutes refused every message in between with call_in_progress. As in
-- 20261102220000_ai_budget_windows.sql, with only that changed.
create or replace function public.start_ai_call(
  feature public.ai_feature,
  model text,
  input_tokens integer
)
returns public.ai_call
language plpgsql
-- Writes the calls in flight and usage, which callers may not.
security definer
set search_path = ''
as $$
declare
  limits public.ai_feature_limits;
  price public.ai_model_prices;
  access public.ai_access;
  result public.ai_call;
begin
  if (select auth.uid()) is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if input_tokens is null or input_tokens < 0 then
    raise exception 'input_tokens must be a count' using errcode = '22023';
  end if;

  -- One start at a time per user, so that each one sees what the one before set aside.
  perform pg_advisory_xact_lock(hashtextextended('ai_calls ' || (select auth.uid())::text, 0));

  -- Calls left behind are counted at their most now, which frees their places: after 3 minutes, as
  -- an Edge Function lives 150 seconds at most and a call that long was ended with it (#796).
  perform public.record_ai_usage(c.call_id, 0, 0, 0, 0, known => false)
  from public.ai_calls_in_flight c
  where c.user_id = (select auth.uid()) and c.started_at < now() - interval '3 minutes';

  access := public.ai_access(start_ai_call.feature);
  result.reason := access.reason;
  if access.allowed then
    select * into limits from public.ai_feature_limits l where l.feature = start_ai_call.feature;
    price := public.ai_model_price(model, now());
    if exists (
      select 1 from public.ai_calls_in_flight c
      where c.user_id = (select auth.uid()) and c.feature = start_ai_call.feature
    ) then
      result.reason := 'call_in_progress';
    else
      result.reason := public.ai_call_refusal(
        limits, price, input_tokens, access.used_usd, access.budget_usd, access.by_count
      );
    end if;
    if result.reason is null then
      insert into public.ai_calls_in_flight (user_id, feature, model, reserved_usd, counted, free)
      values (
        (select auth.uid()), start_ai_call.feature, start_ai_call.model,
        public.ai_cost(price, input_tokens, 0, limits.max_output_tokens), input_tokens > 0,
        public.plan_of((select auth.uid())) = 'free'
      )
      returning call_id into result.call_id;
      result.max_output_tokens := limits.max_output_tokens;
    end if;
  end if;
  result.allowed := result.reason is null;
  return result;
end;
$$;

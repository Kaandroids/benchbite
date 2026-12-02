-- Why a call to a model failed, kept with what it cost (#807, ADR 0195), so that how often Bite
-- and the other features fail, and why, can be read for longer than the function logs keep:
-- `rate_limited` (429, the provider had no capacity), `stalled` (504, its answer did not come in
-- time), `unavailable` (another 5xx, or the connection broke off), `stopped` (499, the user
-- stopped it), `refused` (another 4xx) and `error` (anything else). None for a call that
-- succeeded; a call left behind keeps none either, and is told apart by being estimated.

create type public.ai_failure as enum (
  'rate_limited', 'stalled', 'unavailable', 'stopped', 'refused', 'error'
);

alter table public.ai_usage add column failure public.ai_failure;

-- The function gains `failure`, last and optional, so that the functions deployed before it keep
-- calling it as they did (ADR 0157). Otherwise as in 20261102220000_ai_budget_windows.sql.
drop function public.record_ai_usage(uuid, integer, integer, integer, integer, boolean, boolean);

create function public.record_ai_usage(
  call_id uuid,
  input_tokens integer,
  cached_input_tokens integer,
  output_tokens integer,
  thinking_tokens integer,
  known boolean default true,
  given boolean default null,
  failure public.ai_failure default null
)
returns numeric
language plpgsql
set search_path = ''
as $$
declare
  started public.ai_calls_in_flight;
  price public.ai_model_prices;
  cost numeric;
begin
  delete from public.ai_calls_in_flight c where c.call_id = record_ai_usage.call_id
  returning * into started;
  if not found then
    -- Left behind, and counted at its most already.
    select u.call_id, u.user_id, u.feature, u.model, u.created_at, u.cost_usd, u.free
    into started.call_id, started.user_id, started.feature, started.model, started.started_at,
      started.reserved_usd, started.free
    from public.ai_usage u
    where u.call_id = record_ai_usage.call_id and u.estimated
    for update;
    if not found then
      raise exception 'No call % was started, or it was recorded already', call_id
        using errcode = 'BB034';
    end if;
  end if;

  price := public.ai_model_price(started.model, started.started_at);
  if price is null then
    raise exception 'No price is known for model %', started.model using errcode = 'BB033';
  end if;
  cost := case
    when known then public.ai_cost(price, input_tokens, cached_input_tokens, output_tokens)
    else started.reserved_usd
  end;

  insert into public.ai_usage (
    call_id, user_id, feature, model, input_tokens, cached_input_tokens, output_tokens,
    thinking_tokens, cost_usd, estimated, created_at, free, given, failure
  )
  values (
    started.call_id, started.user_id, started.feature, started.model, input_tokens,
    cached_input_tokens, output_tokens, thinking_tokens, cost, not known, started.started_at,
    started.free, record_ai_usage.given, record_ai_usage.failure
  )
  on conflict on constraint ai_usage_call_id_key do update set
    input_tokens = excluded.input_tokens,
    cached_input_tokens = excluded.cached_input_tokens,
    output_tokens = excluded.output_tokens,
    thinking_tokens = excluded.thinking_tokens,
    cost_usd = excluded.cost_usd,
    estimated = excluded.estimated,
    given = excluded.given,
    failure = excluded.failure;
  return cost;
end;
$$;

revoke all on function public.record_ai_usage(
  uuid, integer, integer, integer, integer, boolean, boolean, public.ai_failure
) from public, anon, authenticated;
grant execute on function public.record_ai_usage(
  uuid, integer, integer, integer, integer, boolean, boolean, public.ai_failure
) to service_role;

-- How each day's calls ended, by feature and model, for reading the failure rate and alerting on
-- it (#556): the operator's, as no user may read others' calls.
create view public.ai_call_outcomes
with (security_invoker = true)
as
select
  (u.created_at at time zone 'UTC')::date as day,
  u.feature,
  u.model,
  case
    when u.failure is not null then u.failure::text
    when u.estimated then 'left_behind'
    else 'ok'
  end as outcome,
  count(*) as calls,
  sum(u.cost_usd) as cost_usd
from public.ai_usage u
group by 1, 2, 3, 4;

revoke all on public.ai_call_outcomes from public, anon, authenticated;
grant select on public.ai_call_outcomes to service_role;

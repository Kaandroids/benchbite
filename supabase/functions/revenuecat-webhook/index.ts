// RevenueCat's webhook (#434, ADR 0200): writes the plan the stores give and keeps each trial.
import '@supabase/functions-js/edge-runtime.d.ts';
import { withSupabase } from '@supabase/server';

import type { Database } from '../_shared/database.types.ts';
import { handleRevenueCatEvent } from './handler.ts';
import { subscriberFetcher } from './revenuecat.ts';
import { reported } from '../_shared/reporting.ts';

const secretKey = Deno.env.get('REVENUECAT_SECRET_KEY');

export default reported({
  // RevenueCat calls it with the Authorization header set in its dashboard, which the handler
  // compares in constant time; it has no user's JWT, so the platform's check is off. No browser
  // calls it, so CORS is off.
  fetch: withSupabase<Database>({ auth: 'none', cors: 'disabled' }, (req, ctx) =>
    handleRevenueCatEvent(req, {
      admin: ctx.supabaseAdmin,
      authorization: Deno.env.get('REVENUECAT_WEBHOOK_AUTHORIZATION'),
      fetchSubscriber: secretKey ? subscriberFetcher(secretKey) : undefined,
    }),
  ),
});

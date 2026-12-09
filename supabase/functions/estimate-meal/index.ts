// Estimates a meal from photos of it (#299, ADR 0059), for the user to check before it is logged.
import '@supabase/functions-js/edge-runtime.d.ts';
import { withSupabase } from '@supabase/server';

import { appUsersOnly } from '../_shared/app_user.ts';
import { supportedOnly } from '../_shared/app_version.ts';
import type { Database } from '../_shared/database.types.ts';
import { handleEstimateRequest } from './handler.ts';
import { reported } from '../_shared/reporting.ts';

export default reported({
  // Only signed-in users can call it; guests are refused by ai_access(). The foods are searched
  // with the user's token, so row level security applies; the call's usage is recorded with the
  // service role (ADR 0051). CORS is off, because only the native app calls the function.
  // An assistant's token is refused before anything else (ADR 0207).
  // A build of the app that is no longer supported is refused next (ADR 0157).
  fetch: withSupabase<Database>(
    { auth: 'user', cors: 'disabled' },
    appUsersOnly(
      supportedOnly((req, ctx) =>
        handleEstimateRequest(req, { supabase: ctx.supabase, admin: ctx.supabaseAdmin }),
      ),
    ),
  ),
});

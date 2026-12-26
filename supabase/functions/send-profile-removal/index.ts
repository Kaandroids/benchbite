// Tells the owner of a profile what support removed from it and why (#970, ADR 0240), and deletes a
// removed photo. A trigger on profile_removals calls it.
import '@supabase/functions-js/edge-runtime.d.ts';
import { withSupabase } from '@supabase/server';

import type { Database } from '../_shared/database.types.ts';
import { emailSender } from '../_shared/email.ts';
import { reported } from '../_shared/reporting.ts';
import { handleProfileRemoval } from './handler.ts';

export default reported({
  // Only the database calls it, with the project's secret API key in the apikey header, which is
  // compared in constant time; the platform's JWT check is off, as the key is no JWT. Users and the
  // publishable key are refused. CORS is off, because no browser calls the function.
  fetch: withSupabase<Database>({ auth: 'secret', cors: 'disabled' }, (req, ctx) =>
    handleProfileRemoval(req, { admin: ctx.supabaseAdmin, send: emailSender() }),
  ),
});

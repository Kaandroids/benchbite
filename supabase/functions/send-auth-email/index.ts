// Supabase Auth's Send Email Hook (#740, ADR 0179): sends each email with a code, within five a day
// per account and per address.
import '@supabase/functions-js/edge-runtime.d.ts';
import { withSupabase } from '@supabase/server';

import type { Database } from '../_shared/database.types.ts';
import { emailSender } from '../_shared/email.ts';
import { reported } from '../_shared/reporting.ts';
import { handleAuthEmail } from './handler.ts';

export default reported({
  // Auth calls it, signed with the hook's secret, which the handler checks; it has no user's JWT,
  // so the platform's check is off. No browser calls it, so CORS is off.
  fetch: withSupabase<Database>({ auth: 'none', cors: 'disabled' }, (req, ctx) =>
    handleAuthEmail(req, {
      admin: ctx.supabaseAdmin,
      send: emailSender(),
      secret: Deno.env.get('SEND_EMAIL_HOOK_SECRET'),
    }),
  ),
});

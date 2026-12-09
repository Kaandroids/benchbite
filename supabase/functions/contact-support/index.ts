// The app's contact form (ADR 0180): a message to support from the signed-in user, guest or
// account, limited per account and address.
import '@supabase/functions-js/edge-runtime.d.ts';
import { withSupabase } from '@supabase/server';

import { appUsersOnly } from '../_shared/app_user.ts';
import type { Database } from '../_shared/database.types.ts';
import { emailSender } from '../_shared/email.ts';
import { reported } from '../_shared/reporting.ts';
import { handleContactSupport } from './handler.ts';

export default reported({
  // Only signed-in users, anonymous ones included, can call it. Reading the user's address and
  // counting take the service role. CORS is off, because only the native app calls the function.
  // An assistant's token is refused before anything else (ADR 0207).
  fetch: withSupabase<Database>(
    { auth: 'user', cors: 'disabled' },
    appUsersOnly((req, ctx) =>
      handleContactSupport(req, {
        admin: ctx.supabaseAdmin,
        send: emailSender(),
        userId: ctx.userClaims!.id,
      }),
    ),
  ),
});

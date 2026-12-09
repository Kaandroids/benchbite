// Emails the signed-in account a code that confirms deleting it from the app (#438, ADR 0095).
import '@supabase/functions-js/edge-runtime.d.ts';
import { withSupabase } from '@supabase/server';

import { appUsersOnly } from '../_shared/app_user.ts';
import type { Database } from '../_shared/database.types.ts';
import { emailSender } from '../_shared/email.ts';
import { reported } from '../_shared/reporting.ts';
import { handleSendCode } from './handler.ts';

export default reported({
  // Only signed-in users can call it, and it sends only to the stored address of the user the
  // token belongs to (#528). Keeping codes takes the service role. CORS is off, because only the
  // native app calls the function.
  // Not refused for a build that is no longer supported (ADR 0157): deleting stays possible.
  // An assistant's token is refused before anything else (ADR 0207).
  fetch: withSupabase<Database>(
    { auth: 'user', cors: 'disabled' },
    appUsersOnly((req, ctx) =>
      handleSendCode(req, {
        admin: ctx.supabaseAdmin,
        send: emailSender(),
        userId: ctx.userClaims!.id,
      }),
    ),
  ),
});

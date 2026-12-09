// Deletes the signed-in user, guest or account, and all that is theirs (#134, ADR 0087). An account
// proves its owner asks with a code from its email, by signing in with its password (#438, ADR
// 0095, ADR 0127), or by confirming with Apple, which also revokes Apple's token (ADR 0187).
import '@supabase/functions-js/edge-runtime.d.ts';
import { withSupabase } from '@supabase/server';

import { appUsersOnly } from '../_shared/app_user.ts';
import { appleKey } from '../_shared/apple.ts';
import type { Database } from '../_shared/database.types.ts';
import { reported } from '../_shared/reporting.ts';
import { customerRemover } from '../_shared/revenuecat_customer.ts';
import { handleDeleteRequest, passwordSignInFromClaims } from './handler.ts';

export default reported({
  // Only signed-in users, anonymous ones included, can call it, and it deletes only the user the
  // token belongs to, a guest or an account as stored, whatever the token says (#528). Deleting a
  // user takes the service role. CORS is off, because only the native app calls the function.
  // Not refused for a build that is no longer supported (ADR 0157): deleting stays possible.
  // An assistant's token is refused before anything else (ADR 0207).
  fetch: withSupabase<Database>(
    { auth: 'user', cors: 'disabled' },
    appUsersOnly((req, ctx) =>
      handleDeleteRequest(req, {
        admin: ctx.supabaseAdmin,
        userId: ctx.userClaims!.id,
        passwordSignInAt: passwordSignInFromClaims(ctx.jwtClaims),
        appleKey: appleKey(),
        removeCustomer: customerRemover(Deno.env.get('REVENUECAT_SECRET_KEY')),
      }),
    ),
  ),
});

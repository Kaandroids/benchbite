// The connector's MCP server (#847, ADR 0205), which an assistant the user connected calls with
// the token Auth's OAuth server gave it.
import '@supabase/functions-js/edge-runtime.d.ts';
import { withOAuthProtectedResource, withSupabase } from '@supabase/server';

import type { Database } from '../_shared/database.types.ts';
import { reported } from '../_shared/reporting.ts';
import { handleMcpRequest } from './handler.ts';
import { resourceUrl } from './resource.ts';

export default reported({
  // Without a token, the answer is 401 with where to sign in (RFC 9728), which the assistant
  // starts the OAuth flow from; the metadata itself is served at .../oauth-protected-resource.
  // Only an assistant's token is let in: it is not wrapped in appUsersOnly, which refuses exactly
  // those (ADR 0207), and the app's own tokens are refused in the handler.
  // Behind its short address (MCP_RESOURCE_URL, ADR 0216) it calls itself by that address, which
  // RFC 9728 asks to equal the one the assistant called; locally, by the functions' own.
  fetch: withOAuthProtectedResource(
    { resourceServer: resourceUrl() },
    withSupabase<Database>({ auth: 'user' }, (req, ctx) =>
      handleMcpRequest(req, { supabase: ctx.supabase, claims: ctx.jwtClaims }),
    ),
  ),
});

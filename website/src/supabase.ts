// Supabase for the pages that sign in, as the consent page of the connector (ADR 0205). The API is
// on the origin of the Edge Functions' address, so the two cannot point at different projects; the
// publishable key is no secret, and without one the local stack's is used, as for the app.
import { createClient } from '@supabase/supabase-js';

import { FUNCTIONS_URL } from './functions';

/** The local stack's publishable key, the same on every machine. */
const LOCAL_KEY = 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH';

export const SUPABASE_URL = new URL(FUNCTIONS_URL).origin;

/**
 * A client whose session lives in the tab: it is gone once the tab is closed, so signing in to
 * connect an assistant leaves nothing signed in on a shared computer. Signing in with Apple or
 * Google returns with a code that the page trades for the session (PKCE), its verifier kept in the
 * same tab (ADR 0218).
 */
export const createSupabase = () =>
  createClient(SUPABASE_URL, import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY || LOCAL_KEY, {
    auth: {
      storage: window.sessionStorage,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
  });

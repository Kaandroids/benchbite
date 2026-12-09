// The website's contact form (ADR 0180): a message to support, checked by Turnstile and limited
// per address and IP.
import '@supabase/functions-js/edge-runtime.d.ts';
import { withSupabase } from '@supabase/server';

import type { Database } from '../_shared/database.types.ts';
import { emailSender } from '../_shared/email.ts';
import { siteUrl } from '../_shared/site.ts';
import { handleContactForm } from './handler.ts';
import { reported } from '../_shared/reporting.ts';

export default reported({
  // Anyone can write, as the form is for people with or without the app: Turnstile and the limits
  // guard it. The platform's JWT check is off, as a form sends none. CORS is off: the browser posts
  // the form and follows the redirect, and no script reads the answer.
  fetch: withSupabase<Database>({ auth: 'none', cors: 'disabled' }, (req, ctx) =>
    handleContactForm(req, {
      admin: ctx.supabaseAdmin,
      send: emailSender(),
      siteUrl: siteUrl(),
      turnstileSecret: Deno.env.get('TURNSTILE_SECRET_KEY'),
    }),
  ),
});

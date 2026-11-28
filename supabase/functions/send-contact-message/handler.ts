// The work of send-contact-message (ADR 0180): the website's contact form. A message checked by
// Turnstile and within the limits goes to support by email, with the sender's address to reply to;
// the form is then sent on to a page that says whether it went.
import type { Send } from '../_shared/email.ts';
import { contactMessageOf, supportEmail } from '../_shared/contact.ts';
import { sha256Hex } from '../_shared/hash.ts';
import { readForm } from '../_shared/request.ts';
import { redirect, siteLocale, sitePage } from '../_shared/site.ts';
import { clientIp } from '../_shared/site_link.ts';
import { type Client, logError } from '../_shared/supabase.ts';
import { turnstileAccepts } from '../_shared/turnstile.ts';

export type ContactFormContext = {
  /** A client with the service role, which counts the messages. */
  admin: Client;
  send: Send;
  siteUrl: string;
  /** The Turnstile widget's secret. */
  turnstileSecret: string | undefined;
  fetcher?: typeof fetch;
};

/**
 * A message of 2,000 characters, with the form's other fields and the widget's token: 2,000
 * characters of three UTF-8 bytes each are 18,000 characters once the form encodes each byte.
 */
const MAX_FORM = 32 * 1024;

export async function handleContactForm(req: Request, ctx: ContactFormContext): Promise<Response> {
  if (req.method !== 'POST') {
    return Response.json({ error: 'method_not_allowed' }, { status: 405 });
  }
  const form = await readForm(req, MAX_FORM);
  const locale = siteLocale(form.get('locale'));
  const failed = redirect(sitePage(ctx.siteUrl, locale, 'support/failed'));
  const contact = contactMessageOf({
    topic: form.get('topic'),
    email: form.get('email'),
    name: form.get('name'),
    message: form.get('message'),
  });
  if (!contact) return failed;
  if (!ctx.turnstileSecret) {
    console.error('TURNSTILE_SECRET_KEY is not set');
    return failed;
  }
  const ip = clientIp(req.headers);
  if (
    !(await turnstileAccepts(
      form.get('cf-turnstile-response') ?? '',
      ip,
      ctx.turnstileSecret,
      ctx.fetcher,
    ))
  ) {
    return failed;
  }
  const { data: counted, error } = await ctx.admin.rpc('count_contact_message', {
    p_email: contact.email,
    p_ip_hash: await sha256Hex(ip),
  });
  if (error) {
    logError('Counting the message to support failed', error);
    return failed;
  }
  if (counted === null) return failed;
  try {
    await ctx.send(supportEmail({ ...contact, locale, from: 'website' }));
  } catch (cause) {
    logError('Sending the message to support failed', cause);
    // Not sent, so not counted: a mail service that is down does not use up the sender's limits.
    const { error: takeBack } = await ctx.admin.rpc('take_back_contact_message', { p_id: counted });
    if (takeBack) logError('Taking back the message to support failed', takeBack);
    return failed;
  }
  return redirect(sitePage(ctx.siteUrl, locale, 'support/sent'));
}

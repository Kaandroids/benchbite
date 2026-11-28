// The work of contact-support (ADR 0180): the app's contact form. A message from the signed-in
// user, guest or account, goes to support by email within the limits, with the account's address
// to reply to, or for a guest the one they give.
import { contactMessageOf, supportEmail } from '../_shared/contact.ts';
import type { Send } from '../_shared/email.ts';
import { readJson } from '../_shared/request.ts';
import { siteLocale } from '../_shared/site.ts';
import { type Client, logError } from '../_shared/supabase.ts';

export type ContactSupportContext = {
  /** A client with the service role, which reads the user's address and counts the messages. */
  admin: Client;
  send: Send;
  /** The user the request's token belongs to. */
  userId: string;
};

/** Why the app's contact form is refused, which the app has its own words for. */
export type ContactRefusal = 'method_not_allowed' | 'invalid' | 'too_many_messages' | 'unavailable';

const refused = (error: ContactRefusal, status: number) => Response.json({ error }, { status });

/** A message of 2,000 characters of up to four UTF-8 bytes each, with the other fields. */
const MAX_BODY = 16 * 1024;

export async function handleContactSupport(
  req: Request,
  { admin, send, userId }: ContactSupportContext,
): Promise<Response> {
  if (req.method !== 'POST') return refused('method_not_allowed', 405);
  const body = await readJson(req, MAX_BODY);
  const fields = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};

  const { data: found, error: userError } = await admin.auth.admin.getUserById(userId);
  if (userError || !found.user) {
    logError('Reading the user who writes to support failed', userError);
    return refused('unavailable', 503);
  }
  // An account is answered at its own address, whatever the app sends; a guest gives one.
  const accountEmail = found.user.is_anonymous ? undefined : found.user.email;
  const contact = contactMessageOf({
    topic: fields.topic,
    email: accountEmail ?? fields.email,
    message: fields.message,
  });
  if (!contact) return refused('invalid', 400);

  const { data: counted, error } = await admin.rpc('count_contact_message', {
    p_email: contact.email,
    p_user_id: userId,
  });
  if (error) {
    logError('Counting the message to support failed', error);
    return refused('unavailable', 503);
  }
  if (counted === null) return refused('too_many_messages', 429);
  try {
    await send(
      supportEmail({ ...contact, locale: siteLocale(fields.locale), from: 'app', userId }),
    );
  } catch (cause) {
    logError('Sending the message to support failed', cause);
    // Not sent, so not counted: a mail service that is down does not use up the user's limits.
    const { error: takeBack } = await admin.rpc('take_back_contact_message', { p_id: counted });
    if (takeBack) logError('Taking back the message to support failed', takeBack);
    return refused('unavailable', 503);
  }
  return Response.json({ sent: true });
}

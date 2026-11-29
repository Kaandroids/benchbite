// The work of contact-support (ADR 0180): the app's contact form and bug report. A message from
// the signed-in user, guest or account, goes to support by email within the limits, with the
// account's address to reply to, or for a guest the one they give; a bug report also with the
// technical details the user saw and a screenshot if they added one.
import {
  bugDetailsOf,
  contactMessageOf,
  deliverContactMessage,
  screenshotOf,
} from '../_shared/contact.ts';
import type { Send } from '../_shared/email.ts';
import { readJson } from '../_shared/request.ts';
import { encodedBytes } from '../_shared/base64_bytes.ts';
import { MAX_PHOTO_BYTES } from '../_shared/photos.ts';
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

/**
 * A message of 2,000 characters of up to four UTF-8 bytes each, with the other fields and a bug
 * report's screenshot at its largest as base64.
 */
const MAX_BODY = encodedBytes(MAX_PHOTO_BYTES) + 16 * 1024;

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
  const details = bugDetailsOf(fields.details);
  const screenshot = screenshotOf(fields.screenshot);
  if (!contact || details === undefined || screenshot === undefined) {
    return refused('invalid', 400);
  }

  const delivered = await deliverContactMessage(
    admin,
    send,
    {
      ...contact,
      locale: siteLocale(fields.locale),
      from: 'app',
      userId,
      ...(details ? { details } : {}),
      ...(screenshot ? { screenshot } : {}),
    },
    { userId },
  );
  if (delivered === 'limited') return refused('too_many_messages', 429);
  if (delivered === 'failed') return refused('unavailable', 503);
  return Response.json({ sent: true });
}

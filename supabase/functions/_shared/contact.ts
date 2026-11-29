// A message to support (ADR 0180), from the website's form or the app: what it may hold, and the
// email it reaches support@benchbite.com as, with the sender's address to reply to. The message is
// not stored; only the counts that limit it are (count_contact_message()).
import { escape } from './account_email.ts';
import { Base64Data } from './base64.ts';
import { fromBase64 } from './base64_bytes.ts';
import {
  BUG_DETAILS,
  type BugDetails,
  isContactEmail,
  MAX_DETAIL,
  MAX_MESSAGE,
} from './contact_limits.ts';
import type { Email, Send } from './email.ts';
import { MAX_PHOTOS, photosFit } from './photos.ts';
import type { SiteLocale } from './site.ts';
import { type Client, logError } from './supabase.ts';

export const SUPPORT_ADDRESS = 'support@benchbite.com';

/**
 * What a message is about, as the website's and the app's choices name it; the website offers
 * all but `idea`, which is the app's (website/src/i18n).
 */
export const CONTACT_TOPICS = ['question', 'idea', 'problem', 'privacy', 'other'] as const;
export type ContactTopic = (typeof CONTACT_TOPICS)[number];

export const MAX_NAME = 100;

const TOPIC_LABELS: Record<ContactTopic, string> = {
  question: 'Question',
  idea: 'Idea',
  problem: 'Problem',
  privacy: 'Privacy',
  other: 'Other',
};

export type ContactMessage = {
  topic: ContactTopic;
  /** The address to reply to. */
  email: string;
  name?: string;
  message: string;
  /** The sender's language, which the reply should be in. */
  locale: SiteLocale;
  from: 'website' | 'app';
  /** The account it was sent from, in the app. */
  userId?: string;
  /** A bug report's technical details, which the user saw before sending. */
  details?: BugDetails;
  /** A bug report's screenshots, up to three: JPEGs, as base64. */
  screenshots?: string[];
};

/** A bug report's technical details, checked; null when it has none, undefined when not valid. */
export function bugDetailsOf(value: unknown): BugDetails | null | undefined {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'object' || Array.isArray(value)) return undefined;
  const details: BugDetails = {};
  for (const [key, detail] of Object.entries(value)) {
    const known = BUG_DETAILS.find((name) => name === key);
    if (!known || typeof detail !== 'string' || detail.length > MAX_DETAIL) return undefined;
    details[known] = detail;
  }
  return details;
}

/** Whether base64 data is all base64 and a JPEG, as the app makes its screenshots. */
function isJpeg(data: string): boolean {
  // All of it base64, so that nothing else reaches the mail service as an attachment.
  if (!Base64Data.safeParse(data).success) return false;
  const start = fromBase64(data.slice(0, 8));
  return start[0] === 0xff && start[1] === 0xd8 && start[2] === 0xff;
}

/**
 * A bug report's screenshots, checked: up to three JPEGs, as the app makes them, within the
 * photos' sizes (ADR 0062). Null when there are none, undefined when they are something else.
 */
export function screenshotsOf(value: unknown): string[] | null | undefined {
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value) || value.length > MAX_PHOTOS) return undefined;
  if (!value.every((data): data is string => typeof data === 'string')) return undefined;
  if (!photosFit(value.map((data) => ({ data }))) || !value.every(isJpeg)) return undefined;
  return value.length ? value : null;
}

/** A message as a form gives it, checked; undefined when something is missing or too long. */
export function contactMessageOf(fields: {
  topic: unknown;
  email: unknown;
  name?: unknown;
  message: unknown;
}): Pick<ContactMessage, 'topic' | 'email' | 'name' | 'message'> | undefined {
  const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
  const topic = CONTACT_TOPICS.find((known) => known === fields.topic);
  const email = text(fields.email);
  const name = text(fields.name);
  // As one character, as the form's maxlength counts it: browsers send a textarea's breaks as \r\n.
  const message = text(fields.message).replace(/\r\n?/g, '\n');
  if (!topic || !isContactEmail(email)) return undefined;
  if (!message || message.length > MAX_MESSAGE || name.length > MAX_NAME) return undefined;
  return { topic, email, ...(name ? { name } : {}), message };
}

const DETAIL_LABELS: Record<(typeof BUG_DETAILS)[number], string> = {
  app: 'App',
  system: 'System',
  device: 'Device',
  language: 'App language',
};

/** The email support gets: the topic and the first words in its subject, a reply going to the sender. */
export function supportEmail(contact: ContactMessage): Email {
  const firstLine = contact.message.split('\n')[0]!.slice(0, 60);
  const sender = contact.name ? `${contact.name} <${contact.email}>` : contact.email;
  const facts = [
    `From: ${sender}`,
    `Language: ${contact.locale}`,
    `Sent from: ${contact.from === 'app' ? 'the app' : 'the website'}`,
    ...(contact.userId ? [`Account: ${contact.userId}`] : []),
    ...BUG_DETAILS.flatMap((name) => {
      const detail = contact.details?.[name];
      return detail === undefined ? [] : [`${DETAIL_LABELS[name]}: ${detail}`];
    }),
  ];
  return {
    to: SUPPORT_ADDRESS,
    replyTo: contact.email,
    subject: `[${TOPIC_LABELS[contact.topic]}] ${firstLine}`,
    text: [contact.message, '—', ...facts].join('\n\n'),
    ...(contact.screenshots?.length
      ? {
          attachments: contact.screenshots.map((content, index) => ({
            filename: `screenshot-${index + 1}.jpg`,
            contentType: 'image/jpeg',
            content,
          })),
        }
      : {}),
    html: `<div style="font-family: sans-serif; font-size: 15px; line-height: 1.5">
  <p style="white-space: pre-wrap">${escape(contact.message)}</p>
  <hr>
  <p style="color: #676a72">${facts.map(escape).join('<br>')}</p>
</div>`,
  };
}

/**
 * Counts a message within the limits, sends it to support, and takes it back from the count if it
 * could not be sent, so that a mail service that is down does not use up the sender's limits.
 * Counted by the IP's hash from the website, by the account from the app.
 */
export async function deliverContactMessage(
  admin: Client,
  send: Send,
  contact: ContactMessage,
  sender: { ipHash: string } | { userId: string },
): Promise<'sent' | 'limited' | 'failed'> {
  const { data: counted, error } = await admin.rpc('count_contact_message', {
    p_email: contact.email,
    ...('ipHash' in sender ? { p_ip_hash: sender.ipHash } : { p_user_id: sender.userId }),
  });
  if (error) {
    logError('Counting the message to support failed', error);
    return 'failed';
  }
  if (counted === null) return 'limited';
  try {
    await send(supportEmail(contact));
    return 'sent';
  } catch (cause) {
    logError('Sending the message to support failed', cause);
    const { error: takeBack } = await admin.rpc('take_back_contact_message', { p_id: counted });
    if (takeBack) logError('Taking back the message to support failed', takeBack);
    return 'failed';
  }
}

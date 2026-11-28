// A message to support (ADR 0180), from the website's form or the app: what it may hold, and the
// email it reaches support@benchbite.com as, with the sender's address to reply to. The message is
// not stored; only the counts that limit it are (count_contact_message()).
import { escape } from './account_email.ts';
import type { Email } from './email.ts';
import type { SiteLocale } from './site.ts';

export const SUPPORT_ADDRESS = 'support@benchbite.com';

/**
 * What a message is about, as the website's and the app's choices name it; the website offers
 * all but `idea`, which is the app's (website/src/i18n).
 */
export const CONTACT_TOPICS = ['question', 'idea', 'problem', 'privacy', 'other'] as const;
export type ContactTopic = (typeof CONTACT_TOPICS)[number];

export const MAX_MESSAGE = 2000;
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
};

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
  if (!topic || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return undefined;
  if (!message || message.length > MAX_MESSAGE || name.length > MAX_NAME) return undefined;
  return { topic, email, ...(name ? { name } : {}), message };
}

/** The email support gets: the topic and the first words in its subject, a reply going to the sender. */
export function supportEmail(contact: ContactMessage): Email {
  const firstLine = contact.message.split('\n')[0]!.slice(0, 60);
  const sender = contact.name ? `${contact.name} <${contact.email}>` : contact.email;
  const facts = [
    `From: ${sender}`,
    `Language: ${contact.locale}`,
    `Sent from: ${contact.from === 'app' ? 'the app' : 'the website'}`,
    ...(contact.userId ? [`Account: ${contact.userId}`] : []),
  ];
  return {
    to: SUPPORT_ADDRESS,
    replyTo: contact.email,
    subject: `[${TOPIC_LABELS[contact.topic]}] ${firstLine}`,
    text: [contact.message, '—', ...facts].join('\n\n'),
    html: `<div style="font-family: sans-serif; font-size: 15px; line-height: 1.5">
  <p style="white-space: pre-wrap">${escape(contact.message)}</p>
  <hr>
  <p style="color: #676a72">${facts.map(escape).join('<br>')}</p>
</div>`,
  };
}

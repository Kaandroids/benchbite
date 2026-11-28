import { FunctionsFetchError } from '@supabase/supabase-js';
import { useMutation } from '@tanstack/react-query';

import { callFunction, type ExpectedRefusal, FunctionRefusal } from '@/lib/functions';

/** What a message to support is about, as `CONTACT_TOPICS` of the functions names it (ADR 0180). */
export const CONTACT_TOPICS = ['question', 'idea', 'privacy', 'other'] as const;
export type ContactTopic = (typeof CONTACT_TOPICS)[number];

/** The longest message, as the function takes it. */
export const MAX_MESSAGE = 2000;

/** The longest address to reply to, as the function takes it. */
export const MAX_EMAIL = 254;

/** Whether a guest's address to reply to is one the function takes, as contactMessageOf() checks. */
export function isContactEmail(email: string): boolean {
  return email.length <= MAX_EMAIL && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export type ContactMessage = {
  topic: ContactTopic;
  message: string;
  /** The address to reply to, for a guest; an account is answered at its own. */
  email?: string;
  locale: string;
};

/** Why a message could not be sent, which the screen has words for. */
export type ContactError = 'tooMany' | 'invalid' | 'offline' | 'unavailable';

/** Past the limits, not filled in, or a session that ended is the screen's to explain. */
const expectedRefusal: ExpectedRefusal = (_reason, status) => [400, 401, 429].includes(status);

/** Sends a message to support from the signed-in user, guest or account (ADR 0180). */
export function useSendContactMessage() {
  return useMutation({
    meta: { where: 'Could not send the message to support' },
    mutationFn: (message: ContactMessage) =>
      callFunction('contact-support', { ...message }, expectedRefusal),
  });
}

/** The reason a message to support was not sent. */
export function contactError(error: unknown): ContactError {
  if (error instanceof FunctionRefusal) {
    if (error.reason === 'too_many_messages') return 'tooMany';
    if (error.reason === 'invalid') return 'invalid';
    return 'unavailable';
  }
  if (error instanceof FunctionsFetchError) return 'offline';
  return 'unavailable';
}

import { FunctionsFetchError } from '@supabase/supabase-js';
import { useMutation } from '@tanstack/react-query';

import { type BugDetails, isContactEmail, MAX_MESSAGE } from '@shared/contact_limits';

import { callFunction, type ExpectedRefusal, FunctionRefusal } from '@/lib/functions';

/** What a message to support is about, as `CONTACT_TOPICS` of the functions names it (ADR 0180). */
export const CONTACT_TOPICS = ['question', 'idea', 'privacy', 'other'] as const;
export type ContactTopic = (typeof CONTACT_TOPICS)[number];

export { isContactEmail, MAX_MESSAGE };

export type ContactMessage = {
  /** A topic of the contact form, or a problem from the bug report. */
  topic: ContactTopic | 'problem';
  message: string;
  /** The address to reply to, for a guest; an account is answered at its own. */
  email?: string;
  locale: string;
  /** A bug report's technical details, as the user saw them. */
  details?: BugDetails;
  /** A bug report's screenshot: a JPEG, as base64. */
  screenshot?: string;
};

/** Why a message could not be sent, which the screen has words for. */
export type ContactError = 'tooMany' | 'invalid' | 'offline' | 'unavailable';

/** Past the limits, not filled in, or a session that ended is the screen's to explain. */
const expectedRefusal: ExpectedRefusal = (_reason, status) => [400, 401, 429].includes(status);

/** Sends a message or a bug report to support from the signed-in user, guest or account (ADR 0180). */
export function useSendContactMessage() {
  return useMutation({
    meta: { where: 'Could not send the message to support' },
    mutationFn: (message: ContactMessage) =>
      callFunction('contact-support', message, expectedRefusal),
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

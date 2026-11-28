import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';
import { useMutation } from '@tanstack/react-query';

import { supabase } from '@/lib/supabase';

/** What a message to support is about, as `CONTACT_TOPICS` of the functions names it (ADR 0180). */
export const CONTACT_TOPICS = ['question', 'idea', 'privacy', 'other'] as const;
export type ContactTopic = (typeof CONTACT_TOPICS)[number];

/** The longest message, as the function takes it. */
export const MAX_MESSAGE = 2000;

export type ContactMessage = {
  topic: ContactTopic;
  message: string;
  /** The address to reply to, for a guest; an account is answered at its own. */
  email?: string;
  locale: string;
};

/** Why a message could not be sent, which the screen has words for. */
export type ContactError = 'tooMany' | 'invalid' | 'offline' | 'unavailable';

/** contact-support's answer that it did not send the message, with its reason. */
class ContactRefusal extends Error {
  /** Past the limits or not filled in is the user's to change, and reportError() leaves it out. */
  readonly expected: boolean;

  constructor(
    readonly reason: string,
    readonly status: number,
  ) {
    super(`contact-support refused: ${reason}`);
    this.expected = status === 429 || status === 400;
  }
}

/** Sends a message to support from the signed-in user, guest or account (ADR 0180). */
export function useSendContactMessage() {
  return useMutation({
    meta: { where: 'Could not send the message to support' },
    mutationFn: async (message: ContactMessage) => {
      const { error } = await supabase.functions.invoke('contact-support', { body: message });
      if (error instanceof FunctionsHttpError) {
        const context = error.context as Response;
        const answer = (await context.json().catch(() => null)) as { error?: unknown } | null;
        throw new ContactRefusal(String(answer?.error ?? 'unknown'), context.status);
      }
      if (error) {
        throw error;
      }
    },
  });
}

/** The reason a message to support was not sent. */
export function contactError(error: unknown): ContactError {
  if (error instanceof ContactRefusal) {
    if (error.reason === 'too_many_messages') return 'tooMany';
    if (error.reason === 'invalid') return 'invalid';
    return 'unavailable';
  }
  if (error instanceof FunctionsFetchError) return 'offline';
  return 'unavailable';
}

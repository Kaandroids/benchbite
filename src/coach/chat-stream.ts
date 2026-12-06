import type { ChatRefusal, ChatRequest, ChatEvent as SharedChatEvent } from '@shared/coach/chat';
import { randomUUID } from 'expo-crypto';

import { functionRefusal } from '@/lib/errors';
import { postFunction, supabase } from '@/lib/supabase';

import type { AnswerExpression } from './bite-expressions';

/** What coach-chat tells the app as Bite answers, one server-sent event each (ADR 0052). */
export type ChatEvent = SharedChatEvent<AnswerExpression>;

export type { ChatRequest };

/**
 * Reads the server-sent events in `buffer` that are complete, and returns them with what is left
 * of the next one. An event Bite's function does not send is skipped.
 */
export function readEvents(buffer: string): { events: ChatEvent[]; rest: string } {
  const blocks = buffer.replaceAll('\r\n', '\n').split('\n\n');
  const rest = blocks.pop() ?? '';
  const events: ChatEvent[] = [];
  for (const block of blocks) {
    let name = '';
    let data = '';
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) name = line.slice(6).trim();
      else if (line.startsWith('data:')) data += line.slice(5).trim();
    }
    if (!name || !data) continue;
    try {
      events.push({ event: name, ...JSON.parse(data) } as ChatEvent);
    } catch {
      // A broken event is left out; the answer goes on.
    }
  }
  return { events, rest };
}

/**
 * Why a message could not be sent at all: no answer came from coach-chat, or it refused the
 * message, with `refusal` and the index of the `photo` it is about, when it said.
 */
export class ChatRequestError extends Error {
  constructor(
    readonly status: number,
    readonly refusal?: ChatRefusal,
    readonly photo?: number,
  ) {
    super(`coach-chat answered ${status}${refusal ? ` (${refusal})` : ''}`);
    this.name = 'ChatRequestError';
  }
}

/**
 * Why an answer stopped coming after coach-chat began it: its connection broke off, as iOS breaks
 * a suspended app's. The function may still have finished the answer and kept it (#824).
 */
export class ChatStreamBrokenError extends Error {
  constructor() {
    super('The answer of coach-chat broke off');
    this.name = 'ChatStreamBrokenError';
  }
}

/** The error of a response that is no answer, from what coach-chat said in its JSON, if it did. */
async function requestError(response: Response): Promise<ChatRequestError> {
  const body: unknown = await response.json().catch(() => null);
  if (typeof body !== 'object' || body === null) return new ChatRequestError(response.status);
  const { photo } = body as { photo?: unknown };
  return new ChatRequestError(
    response.status,
    functionRefusal(body) as ChatRefusal | undefined,
    typeof photo === 'number' ? photo : undefined,
  );
}

/**
 * Sends a message to Bite and calls `onEvent` with each event as it comes, until the answer ends
 * or `signal` stops it. The global fetch is Expo's, which streams the response's body.
 *
 * Closing the request does not always reach Bite's function, so a stop also tells the server,
 * by the name the request was sent with, and the function stops the answer there too (ADR 0057).
 */
export async function streamChat(
  request: Omit<ChatRequest, 'requestId'>,
  onEvent: (event: ChatEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const requestId = randomUUID();
  const stop = () => {
    // A query runs once it is awaited or followed; what comes of it is not waited for.
    void supabase.rpc('stop_coach_request', { request_id: requestId }).then(() => undefined);
  };
  signal?.addEventListener('abort', stop, { once: true });
  try {
    const response = await postFunction('coach-chat', { ...request, requestId }, signal);
    if (!response.ok) throw await requestError(response);
    if (!response.body) throw new ChatRequestError(response.status);

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      let read: Awaited<ReturnType<typeof reader.read>>;
      try {
        read = await reader.read();
      } catch (error) {
        // Stopped by the user, the read fails as it was meant to.
        throw signal?.aborted ? error : new ChatStreamBrokenError();
      }
      const { done, value } = read;
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const { events, rest } = readEvents(buffer);
      buffer = rest;
      events.forEach(onEvent);
    }
    readEvents(`${buffer}\n\n`).events.forEach(onEvent);
  } finally {
    // An answer that ended is not stopped any more.
    signal?.removeEventListener('abort', stop);
  }
}

// Bite's answer that did not reach the app, read from the thread as coach-chat kept it (#824,
// ADR 0196). iOS breaks the connection of an app that goes to the background, while the function
// goes on, finishes the answer and keeps it with the question.
import { pause } from '@/lib/pause';

import { lastMessages } from './threads';
import type { ChatMessage } from './use-chat';

/** How often, and how many times, the thread is read for an answer still being written. */
export const LOOK_EVERY_MS = 3_000;
export const LOOKS = 20;

/** Reads that may fail before the chat gives up, as with no network. */
const FAILED_READS = 2;

/**
 * How much earlier than the phone's clock says it was sent a question may be kept: the function
 * keeps it as the answer ends, seconds after it was sent, so a little slack for a clock that runs
 * ahead is enough, and a question asked before it is not taken for it.
 */
const CLOCK_SLACK_MS = 2_000;

/** What the user sent: its text, how many photos, whether a voice message, and when. */
export type Sent = { text: string; photos: number; voice: boolean; at: Date };

/**
 * What the thread holds of a message sent: its question with Bite's answer, the question alone,
 * which Bite gave no answer to, or nothing yet.
 */
export type Kept = { answer: ChatMessage } | 'unanswered' | 'nothing';

/** Whether a kept question is the one sent: a voice message's text is what was said in it. */
function isSent(question: ChatMessage, sent: Sent): boolean {
  return (
    !!question.createdAt &&
    question.createdAt.getTime() >= sent.at.getTime() - CLOCK_SLACK_MS &&
    (question.photos?.length ?? 0) === sent.photos &&
    !!question.voice === sent.voice &&
    (sent.voice || question.text === sent.text)
  );
}

/** What the thread's last messages, oldest first, hold of the message sent. */
export function keptAnswer(messages: ChatMessage[], sent: Sent): Kept {
  const index = messages.findLastIndex((message) => message.role === 'user');
  const question = messages[index];
  if (!question || !isSent(question, sent)) return 'nothing';
  const answer = messages[index + 1];
  return answer?.role === 'bite' ? { answer } : 'unanswered';
}

/**
 * Reads the thread until it holds Bite's answer to the message sent, and gives it; none without a
 * thread, when the answer did not come in time, the question was kept without one, or the thread
 * could not be read. A stop through `signal` ends the wait, which it says.
 */
export async function findKeptAnswer(
  threadId: number | undefined,
  sent: Sent,
  signal: AbortSignal,
): Promise<{ answer?: ChatMessage; stopped: boolean }> {
  const none = { stopped: false };
  if (threadId === undefined) return none;
  let failed = 0;
  for (let look = 0; look < LOOKS; look++) {
    if (look > 0) {
      try {
        await pause(LOOK_EVERY_MS, signal);
      } catch {
        return { stopped: true };
      }
    }
    let kept: Kept;
    try {
      kept = keptAnswer(await lastMessages(threadId), sent);
    } catch {
      if (++failed >= FAILED_READS) return none;
      continue;
    }
    if (kept === 'unanswered') return none;
    if (kept !== 'nothing') return { answer: kept.answer, stopped: false };
  }
  return none;
}

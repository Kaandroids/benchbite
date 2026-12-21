// Bite's chat history (#295, ADR 0055): the user's threads, a page at a time, the messages of one,
// and renaming and deleting a thread. Threads and messages are written only by the chat function
// (ADR 0050); the user reads, renames and deletes them under row level security.
import {
  type InfiniteData,
  keepPreviousData,
  skipToken,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import type { Database, Json } from '@/lib/database.types';
import type { ChatRemovedMediaPart } from '@shared/coach/chat';
import { supabase } from '@/lib/supabase';

import type { AnswerExpression } from './bite-expressions';
import { cutOf } from './chat-ending';
import { messagePhotos } from './chat-photos';
import { messageVoice } from './chat-voice';
import { messageMealCards } from './meal-cards';
import { messageNotes } from './notes';
import { messageProposals } from './proposals';
import type { ChatMessage, RemovedMedia } from './use-chat';

export const THREADS_KEY = ['coach-threads'];

/** How many threads `my_coach_threads()` gives at a time. */
const PAGE_SIZE = 50;

/** The longest name a thread may have, as `coach_threads.title` keeps it. */
export const MAX_THREAD_TITLE_LENGTH = 120;

export type ThreadSummary = {
  id: number;
  /** Null when the user cleared it. */
  title: string | null;
  lastMessageAt: Date;
  /** The last message's text, cut for a line; null for one without text. */
  lastMessage: string | null;
  /** How many photos the last message holds, which stand for it without text. */
  lastPhotos: number;
  /**
   * How many photos the user's first message holds, when it has no text: such a thread has no
   * name of its own, and is called by its photos.
   */
  firstPhotos: number;
  /** Whether the last message is a voice message, which stands for it without text. */
  lastVoice: boolean;
  /**
   * Whether the user's first message is a voice message without text, as one that could not be
   * written down: such a thread is called a voice message.
   */
  firstVoice: boolean;
  /** The face of Bite's last answer, if it answered. */
  expression: AnswerExpression | null;
};

type Cursor = { at: string; id: number };

/** A row of `my_coach_threads()` as the app reads it. */
function toSummary(
  row: Database['public']['Functions']['my_coach_threads']['Returns'][number],
): ThreadSummary {
  return {
    id: row.id,
    title: row.title,
    lastMessageAt: new Date(row.last_message_at),
    lastMessage: row.last_message,
    lastPhotos: row.last_photos,
    firstPhotos: row.first_photos,
    lastVoice: row.last_voice,
    firstVoice: row.first_voice,
    expression: row.expression,
  };
}

/** The user's threads, latest first, a page at a time, found by `search` when it is given. */
export function useThreads(search: string) {
  const term = search.trim();
  return useInfiniteQuery({
    queryKey: [...THREADS_KEY, 'list', term],
    queryFn: async ({ pageParam }) => {
      const { data, error } = await supabase.rpc('my_coach_threads', {
        ...(term && { search: term }),
        ...(pageParam && { before_at: pageParam.at, before_id: pageParam.id }),
      });
      if (error) {
        throw error;
      }
      return data;
    },
    initialPageParam: undefined as Cursor | undefined,
    // The last list stays while a new search loads, so the screen does not empty as one types.
    placeholderData: keepPreviousData,
    getNextPageParam: (page): Cursor | undefined => {
      const last = page.at(-1);
      return page.length === PAGE_SIZE && last
        ? { at: last.last_message_at, id: last.id }
        : undefined;
    },
    select: (data) => data.pages.flat().map(toSummary),
  });
}

/**
 * The text of a stored message: its text parts, in order, one after the other, as the history
 * reads them too (coach_message_text() in the chat_history migration). A message's photos are read
 * apart, by messagePhotos(): a message of photos alone has no text here, and shows its photos in
 * the chat, and "Photo" or "2 photos" where a line of text stands for it (useThreadText()), as
 * the history counts them (coach_message_photos()).
 */
export function messageText(content: Json): string {
  const parts = Array.isArray(content) ? content : [];
  return parts
    .flatMap((part) =>
      part &&
      typeof part === 'object' &&
      !Array.isArray(part) &&
      part.type === 'text' &&
      typeof part.text === 'string'
        ? [part.text]
        : [],
    )
    .join('\n');
}

/** What a thread's first message holds without text, which names a thread without a name. */
type FirstMedia = Pick<ThreadSummary, 'firstPhotos' | 'firstVoice'>;

/**
 * How a thread is named and its last message said in a line, in the history and wherever a chat
 * is offered: a message of photos alone, which has no text, by its photos, "Photo" or "2 photos",
 * and a voice message not written down as a voice message.
 */
export function useThreadText() {
  const { t } = useTranslation();
  /** What stands for a message without text: a voice message, or its photos; null for neither. */
  const media = (voice: boolean, photos: number) =>
    voice ? t('bite.voice.message') : photos > 0 ? t('bite.photos.count', { count: photos }) : null;
  /** A thread's own name, or its first message's media's; null for neither. */
  const title = (thread: Pick<ThreadSummary, 'title'> & FirstMedia) =>
    thread.title ?? media(thread.firstVoice, thread.firstPhotos);
  return {
    title,
    name: (thread: Pick<ThreadSummary, 'title'> & FirstMedia) =>
      title(thread) ?? t('bite.chats.untitled'),
    line: (thread: Pick<ThreadSummary, 'lastMessage' | 'lastPhotos' | 'lastVoice'>) =>
      thread.lastMessage || media(thread.lastVoice, thread.lastPhotos),
  };
}

/**
 * The photos and voice message of a stored message that were removed 30 days after it was sent
 * (#728, ADR 0170), whose parts keep their type and lose their path; undefined when none was.
 */
export function removedMedia(content: Json): RemovedMedia | undefined {
  const parts = Array.isArray(content) ? content : [];
  const removed = parts.filter(
    (part): part is ChatRemovedMediaPart =>
      !!part && typeof part === 'object' && !Array.isArray(part) && part.removed === true,
  );
  const photos = removed.filter((part) => part.type === 'image').length;
  const voice = removed.some((part) => part.type === 'audio');
  return photos > 0 || voice ? { photos, voice } : undefined;
}

/**
 * What the user's first message holds when it has no text, as `my_coach_threads()` tells it
 * (`first_photos`, `first_voice`), for a chat read with its messages: such a chat is called by it.
 */
export function firstMedia(messages: ChatMessage[]): FirstMedia {
  const first = messages.find((message) => message.role === 'user');
  const untitled = !!first && !first.text;
  return {
    firstPhotos: untitled ? (first.photos?.length ?? 0) + (first.removed?.photos ?? 0) : 0,
    firstVoice: untitled && (!!first.voice || !!first.removed?.voice),
  };
}

/** How many messages of a thread are read at a time: the latest first, then older ones on scroll. */
export const MESSAGE_PAGE = 30;

const MESSAGE_COLUMNS = 'id, role, content, expression, interrupted, created_at';

/** Where the messages before those read so far begin: before the stored message `before`. */
export type OlderMessages = { threadId: number; before: number };

/**
 * A page of a thread's messages before `before`, or its latest without one, oldest first, and
 * where those before it begin, if any. `next` is the role of the message after the page, which
 * says whether its last question was answered.
 */
export async function messagePage(
  threadId: number,
  before?: number,
  next?: ChatMessage['role'],
): Promise<{ messages: ChatMessage[]; older?: OlderMessages }> {
  let query = supabase.from('coach_messages').select(MESSAGE_COLUMNS).eq('thread_id', threadId);
  if (before !== undefined) query = query.lt('id', before);
  // One more than a page, to know whether there are more.
  const { data, error } = await query.order('id', { ascending: false }).limit(MESSAGE_PAGE + 1);
  if (error) {
    throw error;
  }
  const rows = data.slice(0, MESSAGE_PAGE).reverse();
  return {
    messages: storedMessages(rows, next),
    ...(data.length > MESSAGE_PAGE && rows[0] && { older: { threadId, before: rows[0].id } }),
  };
}

/** A thread's last two messages, oldest first: what an answer that broke off is looked for in. */
export async function lastMessages(threadId: number): Promise<ChatMessage[]> {
  const { data, error } = await supabase
    .from('coach_messages')
    .select(MESSAGE_COLUMNS)
    .eq('thread_id', threadId)
    .order('id', { ascending: false })
    .limit(2);
  if (error) {
    throw error;
  }
  return storedMessages(data.reverse());
}

/** A thread's name, latest messages and first question, as `useThreadMessages` gives them. */
async function readThread(threadId: number) {
  const [thread, page, first] = await Promise.all([
    supabase.from('coach_threads').select('title').eq('id', threadId).maybeSingle(),
    messagePage(threadId),
    supabase
      .from('coach_messages')
      .select(MESSAGE_COLUMNS)
      .eq('thread_id', threadId)
      .eq('role', 'user')
      .order('id')
      .limit(1)
      .maybeSingle(),
  ]);
  if (thread.error) {
    throw thread.error;
  }
  if (first.error) {
    throw first.error;
  }
  // Gone, as when it was deleted elsewhere: the chat starts a new one.
  if (!thread.data) {
    return null;
  }
  return {
    title: thread.data.title,
    ...page,
    first: first.data ? storedMessages([first.data])[0] : undefined,
  };
}

/**
 * A thread's name, its latest messages as the chat shows them, oldest first, where older ones
 * begin, and its first question, which names an untitled chat; null for a thread that is gone.
 */
export function useThreadMessages(threadId: number | undefined) {
  return useQuery({
    queryKey: [...THREADS_KEY, 'messages', threadId],
    // Always read again when a chat opens: an answer may have been saved after it closed.
    staleTime: 0,
    queryFn: threadId === undefined ? skipToken : () => readThread(threadId),
  });
}

type StoredMessage = Pick<
  Database['public']['Tables']['coach_messages']['Row'],
  'id' | 'role' | 'content' | 'expression' | 'interrupted' | 'created_at'
>;

/**
 * A thread's messages, oldest first, as the chat shows them, Bite's with the changes it proposed,
 * the meals it estimated and the notes it kept.
 * An answer that stopped short says so, as it did when it came. A question no answer of Bite's
 * followed, as one that failed, is shown as not answered, to ask again; `next` is the role of the
 * message after the last, for a page of them.
 */
export function storedMessages(rows: StoredMessage[], next?: ChatMessage['role']): ChatMessage[] {
  return rows.map((row, index) => {
    const proposals = row.role === 'bite' ? messageProposals(row.content) : [];
    const mealCards = row.role === 'bite' ? messageMealCards(row.content) : [];
    const notes = row.role === 'bite' ? messageNotes(row.content) : [];
    const photos = row.role === 'user' ? messagePhotos(row.content) : [];
    const voice = row.role === 'user' ? messageVoice(row.content) : undefined;
    const removed = row.role === 'user' ? removedMedia(row.content) : undefined;
    return {
      id: `stored-${row.id}`,
      ...(row.role === 'bite' && { storedId: row.id }),
      role: row.role,
      text: messageText(row.content),
      ...(photos.length > 0 && { photos }),
      ...(voice && { voice }),
      ...(removed && { removed }),
      expression: row.expression ?? undefined,
      cut: cutOf(row.interrupted),
      createdAt: new Date(row.created_at),
      ...(proposals.length > 0 && { proposals }),
      ...(mealCards.length > 0 && { mealCards }),
      ...(notes.length > 0 && { notes }),
      ...(row.role === 'user' &&
        (rows[index + 1]?.role ?? next) !== 'bite' && { unanswered: true }),
    };
  });
}

/** A name as it is kept: without spaces around it, within its length; null when empty. */
export function threadTitle(text: string): string | null {
  return text.trim().slice(0, MAX_THREAD_TITLE_LENGTH) || null;
}

/** How long after its last message Bite opens on a thread again, rather than a new one. */
const RECENT_MS = 6 * 60 * 60 * 1000;

/**
 * The user's latest chat, which Bite opens on while it is recent (ADR 0055), and otherwise offers
 * to continue; null without one. Read only when `wanted`.
 */
export function useLastThread(wanted: boolean) {
  return useQuery({
    queryKey: [...THREADS_KEY, 'last'],
    enabled: wanted,
    staleTime: 0,
    // Read once as Bite opens, which decides on it; never again under the open chat.
    refetchOnWindowFocus: false,
    // Bite waits for it before it shows; one that fails opens a new chat at once, not after tries.
    retry: false,
    queryFn: async (): Promise<ThreadSummary | null> => {
      const { data, error } = await supabase.rpc('my_coach_threads', { page_size: 1 });
      if (error) {
        throw error;
      }
      return data[0] ? toSummary(data[0]) : null;
    },
  });
}

/** Whether a chat is recent enough for Bite to open on it again. */
export function isRecent(thread: ThreadSummary, now: Date): boolean {
  return now.getTime() - thread.lastMessageAt.getTime() < RECENT_MS;
}

/** Renames a thread; an empty name clears it. */
export function useRenameThread() {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { where: 'Could not rename the chat' },
    mutationFn: async ({ id, title }: { id: number; title: string }) => {
      const { error } = await supabase
        .from('coach_threads')
        .update({ title: threadTitle(title) })
        .eq('id', id);
      if (error) {
        throw error;
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: THREADS_KEY }),
  });
}

/** Deletes a thread with its messages (ADR 0050); it leaves the lists at once. */
export function useDeleteThread() {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { where: 'Could not delete the chat' },
    onMutate: async (id: number) => {
      await queryClient.cancelQueries({ queryKey: [...THREADS_KEY, 'list'] });
      queryClient.setQueriesData<InfiniteData<{ id: number }[]>>(
        { queryKey: [...THREADS_KEY, 'list'] },
        (data) =>
          data && { ...data, pages: data.pages.map((page) => page.filter((row) => row.id !== id)) },
      );
    },
    mutationFn: async (id: number) => {
      const { error } = await supabase.from('coach_threads').delete().eq('id', id);
      if (error) {
        throw error;
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: THREADS_KEY }),
  });
}

// The request handling of coach-chat (#292, ADR 0052), apart from signing in, so that it can be
// tested with stand-ins for the database and the model. A user's message is answered as a stream
// of events, while Bite may look things up with its tools, and the turn is saved to its thread.
import { z } from 'zod';

import { aiModel, AiRefusedError, checkAiAccess } from '../_shared/ai_usage.ts';
import { Base64Data } from '../_shared/base64.ts';
import { encodedBytes } from '../_shared/base64_bytes.ts';
import {
  type CardNote,
  type ChatEvent as Event,
  type ChatPhotoPart,
  type ChatVoicePart,
  type ChatReason,
  type ChatRefusal,
  type ChatRequest as Body,
  type AdjustedExercise,
  CARD_FEATURES,
  type CardFeature,
  type ExerciseChanges,
  type ProposalTarget,
  type Interruption,
  MAX_MESSAGE_LENGTH,
  MAX_VOICE_BYTES,
  type NoteCard,
  type ProposalCard,
} from '../_shared/coach/chat.ts';
import { Constants, type Database, type Json } from '../_shared/database.types.ts';
import { isObject } from '../_shared/json.ts';
import {
  type Finish,
  type LanguageModel,
  type Message,
  ModelError,
  type Part,
  textOf,
} from '../_shared/llm/mod.ts';
import { MAX_PHOTOS, photosBodyBytes } from '../_shared/photos.ts';
import { LANGUAGES, untagged } from '../_shared/prompt.ts';
import { readJson, TOO_LARGE } from '../_shared/request.ts';
import { keepAlive } from '../_shared/runtime.ts';
import { type Client, logError } from '../_shared/supabase.ts';
import {
  CALL_AS_TEXT,
  CARD_MISSING,
  CARD_NOT_MADE,
  NO_LOOKUPS_LEFT,
  NO_LOOKUPS_NOR_CARDS,
  NOTE_ASKED,
  SAID_ALREADY,
  type Expression,
  FaceReader,
  marker,
  mentionsCard,
  messageText,
  snapshotText,
  SYSTEM,
  TextCallFilter,
  untaggedAll,
  withoutTextCall,
} from './prompt.ts';
import { removeMedia } from './media.ts';
import { type CheckedPhoto, checkPhotos, storePhotos } from './photos.ts';
import { audioPart, type CheckedVoice, checkVoice, storeVoice, transcribe } from './voice.ts';
import { loadSnapshot } from './snapshot.ts';
import { DAY, TIME } from '../_shared/coach/day.ts';
import { mealCardOf, type MealCardState, mealCardStates, mealCardText } from './meal_card.ts';
import { noteOf, noteText } from './notes.ts';
import { CARD_TOOLS, runTool, toolDefinitions } from './tools.ts';
import { alternativeName, workoutName } from '../_shared/coach/workout.ts';

export type ChatContext = {
  /** A client with the user's token. */
  supabase: Client;
  /** A client with the service role, which alone writes threads and messages (ADR 0050). */
  admin: Client;
  userId: string;
  /** For tests; the language model by default. */
  model?: LanguageModel;
  /** For tests; how often a stop is looked for while the answer comes, STOP_CHECK_MS by default. */
  stopCheckMs?: number;
};

const Photo = z.object({
  mimeType: z.literal('image/jpeg'),
  data: Base64Data,
});

/**
 * The most card names a build may list: more than this function knows, to allow for the cards
 * newer builds add, which it leaves out (ADR 0211).
 */
const MAX_CARDS = 20;

const Voice = z.object({
  mimeType: z.literal('audio/mp4'),
  data: Base64Data,
});

const ChatRequest = z
  .object({
    /** The thread to go on with; a new one without. */
    threadId: z.number().int().positive().optional(),
    /** What the user wrote, which may be nothing with photos. */
    message: z.string().trim().max(MAX_MESSAGE_LENGTH).default(''),
    photos: z.array(Photo).max(MAX_PHOTOS).default([]),
    /** A voice message, sent alone. */
    voice: Voice.optional(),
    /** The device's local time, HH:MM. */
    localTime: TIME.optional(),
    /** The app's language, which Bite answers in. */
    language: z.enum(LANGUAGES),
    /** The unit the app shows workouts' weights in; kilograms from builds before pounds. */
    workoutUnit: z.enum(Constants.public.Enums.weight_unit).default('kg'),
    /** The user's day, as their device has it. */
    today: DAY,
    /** The name the app stops this request by. */
    requestId: z.uuid().optional(),
    /** The app's name for the message, kept when it is sent again. */
    messageKey: z.uuid().optional(),
    /** The newer cards the build shows (ADR 0211); none from older builds. */
    // A name this function does not know yet, from a newer build, is left out rather than refused.
    cards: z
      .array(z.string())
      .max(MAX_CARDS)
      .default([])
      .transform((cards) =>
        cards.filter((card): card is CardFeature =>
          (CARD_FEATURES as readonly string[]).includes(card),
        ),
      ),
  })
  .refine((request) => request.message || request.photos.length || request.voice, {
    path: ['message'],
    message: 'A message needs text, a photo or a voice message',
  })
  .refine((request) => !request.voice || (!request.message && !request.photos.length), {
    path: ['voice'],
    message: 'A voice message goes alone',
  }) satisfies z.ZodType<Body>;
type ChatRequest = z.infer<typeof ChatRequest>;

/**
 * The largest body read, in bytes: the photos or the voice message at their largest as base64,
 * whichever is larger, as a voice message goes alone, and room for the rest, the longest message
 * included. A larger one is refused before it is parsed, as `too_large`, whatever it holds.
 */
const MAX_BODY_BYTES = Math.max(photosBodyBytes(0), encodedBytes(MAX_VOICE_BYTES)) + 40_000;

/** The HTTP status each refusal is answered with. */
const STATUS: Record<ChatRefusal, number> = {
  invalid_request: 400,
  too_large: 413,
  thread_not_found: 404,
  photos_too_large: 413,
  photo_not_jpeg: 415,
  photo_has_exif: 422,
  voice_too_large: 413,
  voice_too_long: 413,
  voice_not_m4a: 415,
  unavailable: 500,
};

/** How many earlier messages Bite reads of a thread. */
const HISTORY = 20;

/**
 * How many times Bite may look things up before it has to answer: the plan, the exercises, a
 * proposal, and one more to correct a proposal the database refused (#402).
 */
const MAX_TOOL_ROUNDS = 5;

/**
 * How long into a turn's rounds one may start and still be asked of the fallback should it fail
 * before a word (ADR 0194): a round that starts by then fails within 20 s, and the fallback may
 * wait 45 s for its first part, all inside the function's 150 s. The rounds start after the access
 * check and the snapshot, and a streamed answer has no limit in all, so this keeps the waits for
 * the first part inside the function's life, not the whole answer.
 */
const ASK_AGAIN_WITHIN_MS = 60_000;

/** How many lookups one round may make; more are answered with an error. */
const MAX_CALLS_PER_ROUND = 5;

/** What a saved message may hold (`coach_messages.content`), the answer's text part included. */
const MAX_PARTS = 50;
/**
 * Measured as JSON without spaces; Postgres prints jsonb with a space after each `,` and `:`,
 * which the check counts (65,536 bytes), so this leaves room for them.
 */
const MAX_CONTENT_BYTES = 50_000;

/** What the app is told as the answer comes, each a server-sent event (ADR 0052). */
export type ChatEvent = Event<Expression>;

export async function handleChatRequest(req: Request, context: ChatContext): Promise<Response> {
  if (req.method !== 'POST') {
    return Response.json({ error: 'method_not_allowed' }, { status: 405 });
  }
  const json = await readJson(req, MAX_BODY_BYTES);
  if (json === TOO_LARGE) return refused('too_large');

  const parsed = ChatRequest.safeParse(json);
  if (!parsed.success) {
    return refused('invalid_request', { issues: z.flattenError(parsed.error).fieldErrors });
  }
  const request = parsed.data;
  // Photos are checked before anything is sent or kept (ADR 0062).
  const photos = checkPhotos(request.photos);
  if (!Array.isArray(photos)) {
    const { reason, ...details } = photos;
    return refused(reason, details);
  }
  // So is a voice message (ADR 0072).
  const voice = request.voice && checkVoice(request.voice);
  if (typeof voice === 'string') return refused(voice);
  const media = { photos, voice };

  // The user reads only their own threads, so a thread they may not go on with is not found.
  let history: Message[] = [];
  // Whether Bite made a card earlier in the thread, which its answer may speak of (#386).
  let earlierCard = false;
  // The id of the question a message sent again was kept with, without a whole answer to give
  // back, which the new question takes the name over from.
  let keptQuestionId: number | undefined;
  if (request.threadId) {
    const thread = await context.supabase
      .from('coach_threads')
      .select('id')
      .eq('id', request.threadId)
      .maybeSingle();
    if (thread.error) return failed('Could not read the thread', thread.error);
    if (!thread.data) return refused('thread_not_found');
    const messages = await context.supabase
      .from('coach_messages')
      .select('id, role, content, expression, interrupted, message_key')
      .eq('thread_id', request.threadId)
      .order('id', { ascending: false })
      .limit(HISTORY);
    if (messages.error) return failed('Could not read the thread', messages.error);
    // A message sent again, as after an answer that broke off, gets the answer kept for it,
    // without the model (#829, ADR 0198).
    const kept = request.messageKey ? keptFor(messages.data, request.messageKey) : undefined;
    if (kept?.answer) return replay(request.threadId, kept.question, kept.answer);
    keptQuestionId = kept?.question.id;
    const results = messages.data.flatMap((row) => partsOf(row).map(resultOf));
    earlierCard = results.some(isCardResult);
    const cards = await mealCardStates(context.supabase, results);
    history = messages.data.reverse().flatMap((row) => toMessage(row, cards));
  }

  // Its question is asked again as a new one, which takes the name over from the kept one, so
  // that its answer is found by it next time.
  const asked: Asked = { ...request, keyFrom: keptQuestionId };
  const stop = new Stop(context, request.requestId);
  const body = new ReadableStream<Uint8Array>({
    start: (controller) => {
      const encoder = new TextEncoder();
      // Closed once the answer ended; a transcript may still come after, as when nothing is kept.
      let closed = false;
      const send = (event: ChatEvent) => {
        if (stop.cancelled || closed) return;
        controller.enqueue(encoder.encode(eventText(event)));
      };
      return answer(asked, media, { history, earlierCard }, context, send, stop).finally(() => {
        closed = true;
        if (!stop.cancelled) controller.close();
        return keepAlive(stop.forget());
      });
    },
    // The app stopped the answer: what came is kept, and the model is stopped.
    cancel: () => stop.cancel(),
  });
  return new Response(body, { headers: EVENT_STREAM });
}

const EVENT_STREAM = { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' };

/** An event as a server-sent event. */
function eventText({ event, ...data }: ChatEvent): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

/**
 * A message to Bite, and the question kept earlier with its name, which its own question takes the
 * name over from when it is saved.
 */
type Asked = ChatRequest & { keyFrom?: number };

/** A message of a thread as the chat reads it, to answer a message sent again from it. */
type KeptMessage = Pick<
  Database['public']['Tables']['coach_messages']['Row'],
  'id' | 'role' | 'content' | 'expression' | 'interrupted' | 'message_key'
>;

/**
 * The question named `key` among a thread's latest `messages`, newest first, and the answer kept
 * for it, if one was kept whole or cut at its length limit, which the app shows as final: an
 * answer that stopped short otherwise is asked for again. Undefined when the thread holds no such
 * question.
 */
function keptFor(
  messages: KeptMessage[],
  key: string,
): { question: KeptMessage; answer?: KeptMessage } | undefined {
  const at = messages.findIndex(
    (message) => message.role === 'user' && message.message_key === key,
  );
  if (at === -1) return undefined;
  // The answer is saved with its question, as the message after it.
  const next = at > 0 ? messages[at - 1] : undefined;
  const question = messages[at];
  const whole = !next?.interrupted || next.interrupted === 'cut';
  return next?.role === 'bite' && whole ? { question, answer: next } : { question };
}

/**
 * Gives a kept answer back as it came: what was said in a voice message, as written down, then the
 * answer's face, its cards and its text, and the end of the turn, cut off if it was, at no cost, as
 * no model is asked.
 */
function replay(threadId: number, question: KeptMessage, answer: KeptMessage): Response {
  const asked = partsOf(question);
  const transcript = asked.some((part) => partOfType(part, 'audio'))
    ? textsOf(asked).join('\n')
    : '';
  const parts = partsOf(answer);
  const text = textsOf(parts).join('\n');
  const events: ChatEvent[] = [
    ...(transcript ? [{ event: 'transcript' as const, text: transcript }] : []),
    { event: 'expression', expression: answer.expression ?? 'neutral' },
    ...parts.flatMap((part) => cardEvents(resultOf(part))),
    ...(text ? [{ event: 'text' as const, text }] : []),
    {
      event: 'done',
      threadId,
      messageId: answer.id,
      ...(answer.interrupted && { interrupted: answer.interrupted }),
    },
  ];
  return new Response(events.map(eventText).join(''), { headers: EVENT_STREAM });
}

/** The cards a tool's result is shown as under the answer: a proposal's, a meal's, or a note. */
function cardEvents(result: unknown): ChatEvent[] {
  const proposal = proposalOf(result);
  const mealCard = mealCardOf(result);
  const note = noteOf(result);
  return [
    ...(proposal ? [{ event: 'proposal' as const, proposal }] : []),
    ...(mealCard ? [{ event: 'meal_card' as const, mealCard }] : []),
    ...(note ? [{ event: 'note' as const, note }] : []),
  ];
}

/** How often the function looks whether the app stopped the answer, while it comes. */
const STOP_CHECK_MS = 1000;

/**
 * Whether the app stopped the answer (#327, ADR 0057): its request was closed, which does not
 * always reach the function, or it said so with stop_coach_request(), which the function reads
 * when asked to `look`, at most once a second unless `now`.
 */
class Stop {
  #cancelled = false;
  #asked = false;
  #gone = false;
  #thread?: number;
  #lookedAt = 0;
  /** Aborted once a stop is known, which ends what the model's request waits for at once. */
  readonly #halt = new AbortController();

  constructor(
    private readonly context: ChatContext,
    private readonly requestId: string | undefined,
  ) {}

  /** The app closed the request, so nothing more can be sent to it. */
  get cancelled() {
    return this.#cancelled;
  }

  /** Whether the answer's thread was found deleted, so that nothing of the answer is saved. */
  get gone() {
    return this.#gone;
  }

  /** Whether the answer was stopped, as far as is known now. */
  get stopped() {
    return this.#cancelled || this.#asked || this.#gone;
  }

  /**
   * Looks from now on whether the answer's thread is still there: one deleted, as when the AI
   * consent is withdrawn (ADR 0143), stops the answer, so that nothing more goes to the model.
   */
  follow(threadId: number) {
    this.#thread = threadId;
  }

  cancel() {
    this.#cancelled = true;
    this.#halt.abort();
  }

  /** Aborted once the answer is known to be stopped, for the model's request (#806). */
  get signal(): AbortSignal {
    return this.#halt.signal;
  }

  /**
   * Looks for a stop every STOP_CHECK_MS until `end()`, also while the model sends nothing, as
   * when it stalls: a stop found aborts `signal`, so that the user's place is given up within a
   * second rather than once the model's wait runs out (#806).
   */
  watch(): { end(): void } {
    const timer = setInterval(
      () => void this.look().catch(() => {}),
      this.context.stopCheckMs ?? STOP_CHECK_MS,
    );
    return { end: () => clearInterval(timer) };
  }

  async look({ now = false } = {}): Promise<boolean> {
    const stopped = await this.#look(now);
    if (stopped) this.#halt.abort();
    return stopped;
  }

  async #look(now: boolean): Promise<boolean> {
    if (this.stopped || (!this.requestId && this.#thread === undefined)) return this.stopped;
    const every = this.context.stopCheckMs ?? STOP_CHECK_MS;
    if (!now && Date.now() - this.#lookedAt < every) return false;
    this.#lookedAt = Date.now();
    if (this.requestId) {
      const { data, error } = await this.context.admin
        .from('coach_stops')
        .select('request_id')
        .eq('request_id', this.requestId)
        .eq('user_id', this.context.userId)
        .maybeSingle();
      if (error) logError('Could not look for a stop', error);
      // Once known, a stop stays known: an older read that ends later finds no less.
      if (data) this.#asked = true;
    }
    if (!this.#asked && this.#thread !== undefined) {
      const { data, error } = await this.context.admin
        .from('coach_threads')
        .select('id')
        .eq('id', this.#thread)
        .maybeSingle();
      // A failed read stops nothing, as a failed read of the stops does not.
      if (error) logError('Could not look for the thread', error);
      else if (!data) this.#gone = true;
    }
    return this.stopped;
  }

  /** Removes the stop of this request, if the app sent one. */
  async forget() {
    if (!this.requestId) return;
    const { error } = await this.context.admin
      .from('coach_stops')
      .delete()
      .eq('request_id', this.requestId)
      .eq('user_id', this.context.userId);
    if (error) logError('Could not remove a stop', error);
  }
}

/** Bite's answer as it comes, and what is saved of it. */
class Turn {
  expression?: Expression;
  text = '';
  /** The tool calls and their results, in order, as the message keeps them. */
  trace: Part[] = [];
  usage = { model: undefined as string | undefined, input: 0, cached: 0, output: 0, thinking: 0 };
  /** Why the last request's answer ended, and the provider's own word for it when not a stop. */
  finish?: Finish;
  reason?: string;
  #face = new FaceReader();
  #calls = new TextCallFilter();
  #roundStarted = false;

  constructor(private readonly send: (event: ChatEvent) => void) {}

  /** A new request's answer starts, with its own face to read off. */
  round() {
    this.#face = new FaceReader();
    this.#calls = new TextCallFilter();
    this.#roundStarted = false;
  }

  said(text: string) {
    this.#show(this.#face.push(this.#calls.push(text)));
  }

  /**
   * The end of a request's answer: what was held back while it might have been a tool call
   * written as text, or a face.
   */
  ended() {
    const rest = this.#calls.end();
    if (rest) this.#show(this.#face.push(rest));
    this.#show(this.#face.end());
  }

  #show({ expression, text }: { expression?: Expression; text: string }) {
    // The answer's face is the first one; later requests' faces are only taken off.
    if (expression && !this.expression) {
      this.expression = expression;
      this.send({ event: 'expression', expression });
    }
    if (!text) return;
    // A request's answer after another's goes on after a space.
    if (!this.#roundStarted && this.text && !/\s$/.test(this.text) && !/^\s/.test(text)) {
      text = ` ${text}`;
    }
    this.#roundStarted = true;
    this.text += text;
    this.send({ event: 'text', text });
  }
}

async function answer(
  request: Asked,
  media: Media,
  { history, earlierCard }: { history: Message[]; earlierCard: boolean },
  context: ChatContext,
  send: (event: ChatEvent) => void,
  stop: Stop,
): Promise<void> {
  const ai = { supabase: context.supabase, admin: context.admin, model: context.model };
  const bite = aiModel(ai, 'coach_chat');
  const turn = new Turn(send);
  const outcome: Outcome = { refused: false, asked: false };
  let threadId = request.threadId;
  const { photos, voice } = media;
  // What the user said, written down beside the answer, as a request of its own feature, so that
  // the two run at once (ADR 0072). The thread keeps it as the message's text. It starts once the
  // answer has, so that a message the budget refuses an answer to costs no writing down, and the
  // worker is kept alive for it, as the app may close the stream meanwhile.
  let transcript: Promise<string | undefined> | undefined;
  const writeDown = () => {
    if (!voice || transcript) return;
    transcript = keepAlive(
      transcribe(aiModel(ai, 'coach_voice'), voice).then((text) => {
        if (text) send({ event: 'transcript', text });
        return text;
      }),
    );
  };

  // Nothing is written for a user who may not ask Bite now.
  try {
    await checkAiAccess(context.supabase, 'coach_chat');
  } catch (error) {
    if (error instanceof AiRefusedError) return send({ event: 'error', reason: error.reason });
    logError('Could not read the access to Bite', error);
    return send({ event: 'error', reason: 'unavailable' });
  }

  try {
    // A message stopped before anything began leaves nothing behind.
    if (await stop.look({ now: true })) return;
    // A new thread is started at once, so that the app keeps it however the answer ends; it goes
    // again if the message is refused after all.
    if (!threadId) {
      const created = await context.admin
        .from('coach_threads')
        .insert({ user_id: context.userId })
        .select('id')
        .single();
      // The consent was withdrawn since access was read (BB061, ADR 0143).
      if (created.error?.code === 'BB061') {
        return send({ event: 'error', reason: 'consent_required' });
      }
      if (created.error) throw created.error;
      threadId = created.data.id;
      send({ event: 'thread', threadId });
    }
    stop.follow(threadId);
    const snapshot = await loadSnapshot(context.supabase, request.today, request.localTime);
    const messages: Message[] = [
      ...history,
      // The snapshot goes with the message, as data apart from the rules, and the photos before
      // the message, in this turn only: later turns read them as text (toMessage()).
      {
        role: 'user',
        parts: [
          { type: 'text', text: snapshotText(snapshot, request.language, request.workoutUnit) },
          ...photos.map(({ data }): Part => ({ type: 'image', mimeType: 'image/jpeg', data })),
          ...(voice ? [audioPart(voice)] : []),
          { type: 'text', text: messageText(voice ? VOICE_MESSAGE : request.message) },
        ],
      },
    ];
    const cards = new Set(request.cards);
    const toolContext = {
      supabase: context.supabase,
      language: request.language,
      workoutUnit: request.workoutUnit,
      today: request.today,
      threadId,
      localTime: request.localTime,
      // A voice message has words, as text does; a photo alone has none.
      hasText: !!request.message?.trim() || !!voice,
      savesNotes: snapshot.savesNotes,
      cards,
    };

    // The rounds whose lookups ran, and the three things Bite is told at most once a turn: that its
    // answer wrote a tool call as text, that it spoke of a card it did not make (#386), and that no
    // lookups are left (#387).
    let lookups = 0;
    let toldNoCard = false;
    let toldNoLookups = false;
    let toldTextCall = false;
    // A round that failed before it gave anything is asked once more a turn (#796), while the
    // function has time left for it: it lives 150 s, and asking again may wait 45 s more. It is
    // asked of the fallback model, as the model's own failure is mostly that it has no capacity,
    // and the rest of the turn stays on it (ADR 0194).
    let fallback = false;
    const turnStarted = Date.now();
    while (!(await stop.look({ now: true }))) {
      // Once the lookups are used up, Bite answers with what it has, and may not call a tool.
      const answerOnly = lookups >= MAX_TOOL_ROUNDS;
      const spoken: Part[] = [];
      const calls: Extract<Part, { type: 'toolCall' }>[] = [];
      turn.round();
      // Whether this round may still fall back, decided as it starts, so that a round waited for
      // less is one that falls back.
      const mayFallBack = !fallback && Date.now() - turnStarted < ASK_AGAIN_WITHIN_MS;
      let gave = false;
      const watching = stop.watch();
      try {
        for await (const event of bite.stream(
          {
            system: SYSTEM,
            messages,
            tools: toolDefinitions(cards),
            toolChoice: answerOnly ? 'none' : 'auto',
            ...(fallback && { fallback }),
            // The model's own waits less for its first part only while the fallback can follow.
            ...(mayFallBack && { fallbackNext: true }),
          },
          stop.signal,
        )) {
          gave = true;
          writeDown();
          outcome.asked = true;
          // The end of a round is kept whatever comes, so that what the answer used is too.
          if (event.type !== 'done' && (await stop.look())) break;
          if (event.type === 'text') {
            turn.said(event.text);
            spoken.push(event);
          } else if (event.type === 'toolCall') {
            calls.push(event);
          } else {
            const { usage } = event;
            turn.usage.model = usage.model;
            turn.usage.input += usage.inputTokens;
            turn.usage.cached += usage.cachedInputTokens;
            turn.usage.output += usage.outputTokens;
            turn.usage.thinking += usage.thinkingTokens;
            turn.finish = event.finish;
            turn.reason = event.reason;
          }
        }
      } catch (error) {
        if (stop.stopped) {
          // Stopped while the model sent nothing, or before its answer ended: what came stays,
          // and the question with it, as the request reached the model.
          if (error instanceof ModelError && error.billed) outcome.asked = true;
          turn.ended();
          break;
        }
        if (mayFallBack && !gave && error instanceof ModelError && error.retryable) {
          fallback = true;
          // The failed request reached the model and is counted: the question stays, whatever
          // the second try does.
          if (error.billed) outcome.asked = true;
          console.warn("Bite's answer failed before it began, asked the fallback model", {
            status: error.status,
            message: error.message,
          });
          continue;
        }
        throw error;
      } finally {
        watching.end();
      }
      turn.ended();
      if (stop.stopped) break;
      // A tool call written as text does nothing: it and what follows it are neither shown nor
      // sent back to the model.
      const whole = textOf(spoken);
      const said = withoutTextCall(whole);
      const wroteCall = said !== whole;
      const kept: Part[] = !wroteCall ? spoken : said.trim() ? [{ type: 'text', text: said }] : [];
      // Bite is told a word after what it said in this round, which is kept for it.
      const tell = (text: string) =>
        messages.push(...(kept.length ? [{ role: 'model' as const, parts: kept }] : []), {
          role: 'user',
          parts: [{ type: 'text', text }],
        });

      if (!calls.length) {
        // Bite is asked once to make the call it wrote, whatever the thread made before.
        if (wroteCall && !toldTextCall && !answerOnly) {
          toldTextCall = true;
          console.warn('Bite wrote a tool call as text', { model: turn.usage.model });
          tell(CALL_AS_TEXT);
          continue;
        }
        // The model may write of the card it means to make and end without making it. Told so
        // while it may still make one, it makes it, says why it cannot, or adds nothing; once no
        // tool may be called, it says it could not (#402). While it may, not after a card earlier
        // in the thread, which the answer may speak of: told then, the model made it again or
        // said its answer twice. Once it may not, after one only when a card this answer tried
        // was refused, as the card it speaks of is then most likely that one.
        const made = turn.trace.some(
          (part) => part.type === 'toolResult' && isCardResult(part.result),
        );
        const refusedCard = turn.trace.some(
          (part) =>
            part.type === 'toolResult' &&
            CARD_TOOLS.includes(part.name) &&
            isObject(part.result) &&
            'error' in part.result,
        );
        const noCard =
          !toldNoCard &&
          (!earlierCard || (answerOnly && refusedCard)) &&
          !made &&
          mentionsCard(said, request.language);
        if (!noCard) break;
        toldNoCard = true;
        tell(answerOnly ? CARD_NOT_MADE : CARD_MISSING);
        continue;
      }
      // A model may call a tool all the same once none is left: the call is not run but answered
      // so, and the model asked once more, unless this round already answered.
      if (answerOnly && (toldNoLookups || said.trim())) break;
      if (answerOnly) toldNoLookups = true;
      else lookups++;

      const results: Part[] = [];
      for (const [index, call] of calls.entries()) {
        if (await stop.look({ now: true })) break;
        const result = answerOnly
          ? { error: NO_LOOKUPS_LEFT }
          : index < MAX_CALLS_PER_ROUND
            ? await lookUp(call, toolContext, send)
            : { error: `At most ${MAX_CALLS_PER_ROUND} lookups at once; ask for fewer.` };
        results.push({ type: 'toolResult', id: call.id, name: call.name, result });
      }
      if (stop.stopped) {
        // Stopped among its lookups, the round keeps those that ended, each call with its result,
        // as a proposal made among them is saved, and its card with it.
        turn.trace.push(...calls.slice(0, results.length), ...results);
        break;
      }
      turn.trace.push(...calls, ...results);
      // The model heeds a word beside the results better than the rules or the request's
      // settings: that what it said is shown already, that a note waits for the user's yes, and
      // that no lookups are left.
      const lastLookup = !answerOnly && lookups === MAX_TOOL_ROUNDS;
      const asked = results.some(
        (part) => part.type === 'toolResult' && noteOf(part.result)?.action === 'asked',
      );
      const words = [
        ...(said.trim() ? [SAID_ALREADY] : []),
        ...(asked ? [NOTE_ASKED] : []),
        // A card or note already made, which the chat shows, is spoken of; only without one is
        // Bite told it can make none.
        ...(lastLookup ? [turn.trace.some(isShown) ? NO_LOOKUPS_LEFT : NO_LOOKUPS_NOR_CARDS] : []),
      ];
      messages.push(
        { role: 'model', parts: [...kept, ...calls] },
        {
          role: 'user',
          parts: [...results, ...words.map((text): Part => ({ type: 'text', text }))],
        },
      );
    }
  } catch (error) {
    if (error instanceof AiRefusedError) {
      outcome.failure = error.reason;
      outcome.refused = true;
    } else {
      logError('Bite could not answer', error);
      outcome.failure = 'unavailable';
      // A provider's error that was billed comes from a request that was made; one refused
      // outright, as a token count over the provider's rate, cost nothing and keeps nothing.
      if (error instanceof ModelError && error.billed) outcome.asked = true;
    }
  }

  // An answer the model ended other than by stopping is cut short; the logs say why, as the
  // message keeps only that it was.
  if (turn.finish && turn.finish !== 'stop') {
    console.warn("Bite's answer ended early", {
      finish: turn.finish,
      reason: turn.reason,
      model: turn.usage.model,
    });
  }
  if (!threadId) return send({ event: 'error', reason: outcome.failure ?? 'unavailable' });
  // Nothing is written into a deleted thread, not even its media for a moment (ADR 0143).
  if (stop.gone) return send({ event: 'error', reason: 'not_saved' });
  const end = ending(outcome, {
    // A proposal, a meal or a note made is kept with its card, even if the model ended without a
    // word.
    said: turn.text.trim() !== '' || turn.trace.some(isShown),
    stopped: stop.stopped,
    finish: turn.finish,
  });
  // A new thread goes again when nothing of its message is kept, as when a photo could not be
  // kept either: it would stay empty in the history.
  const dropIfNew = async (id: number) =>
    !request.threadId && (await keepAlive(dropThread(context, id)));
  // The message keeps what was said in its voice message, once written down, also as a question
  // whose answer failed before it began. Nothing is waited for when nothing is kept.
  if (end.keep !== 'nothing') writeDown();
  const said = end.keep === 'nothing' ? undefined : await transcript;
  if (end.keep !== 'turn') {
    const saved =
      end.keep === 'question' &&
      (await keepAlive(saveQuestion(context, threadId, request, media, said)));
    const dropped = !saved && (await dropIfNew(threadId));
    return send({ event: 'error', reason: end.reason, ...(dropped && { dropped: true }) });
  }
  const messageId = await keepAlive(
    saveTurn(context, threadId, request, media, said, turn, end.interrupted),
  );
  if (!messageId) {
    await keepAlive(dropAskedNotes(context, turn.trace));
    const dropped = await dropIfNew(threadId);
    return send({ event: 'error', reason: 'not_saved', ...(dropped && { dropped: true }) });
  }
  send({
    event: 'done',
    threadId,
    messageId,
    ...(end.interrupted && { interrupted: end.interrupted }),
    ...(end.reason && { reason: end.reason }),
  });
  // After the answer is done, which it need not wait for: the notebook links to it once it opens.
  await keepAlive(linkNotes(context, turn.trace, messageId));
}

/** How the requests of an answer went: why they failed, if refused, and if the model was asked. */
export type Outcome = { failure?: ChatReason; refused: boolean; asked: boolean };

/**
 * What is kept of a message, and what the app is told. An answer with text is kept as a turn,
 * saying why it stopped short if it did. Without text, a question the model was asked stays in
 * the thread unanswered, as the app shows it, so that Bite sees it next time; one that never
 * reached the model, or was refused, is not kept.
 */
export function ending(
  { failure, refused, asked }: Outcome,
  answer: { said: boolean; stopped: boolean; finish?: Finish },
):
  | { keep: 'turn'; interrupted?: Interruption; reason?: ChatReason }
  | { keep: 'question' | 'nothing'; reason: ChatReason } {
  if (answer.said) {
    return { keep: 'turn', interrupted: interruption(), reason: failure };
  }
  const reason = failure ?? (answer.finish === 'blocked' ? 'blocked' : 'unavailable');
  // A question the model blocked is not kept either: sent again with every later message, it
  // would be blocked again, at a cost each time.
  const keep = asked && !refused && reason !== 'blocked' ? 'question' : 'nothing';
  return { keep, reason };

  function interruption(): Interruption | undefined {
    if (refused) return 'refused';
    if (failure) return 'failed';
    if (answer.stopped) return 'stopped';
    if (answer.finish !== 'stop') return 'cut';
  }
}

async function lookUp(
  call: Extract<Part, { type: 'toolCall' }>,
  context: Parameters<typeof runTool>[2],
  send: (event: ChatEvent) => void,
): Promise<unknown> {
  send({ event: 'tool_start', name: call.name });
  // What the user named things comes back with it, and may not pass for a snapshot either.
  const result = untaggedAll(await runTool(call.name, call.args, context));
  send({ event: 'tool_end', name: call.name });
  // A proposed change or a meal is shown as a card under the answer, and a note Bite kept as a
  // line; the message keeps them with the result.
  cardEvents(result).forEach(send);
  return result;
}

/** A proposal as Bite reads it back in the history. */
function proposalText(proposal: ProposalCard): string {
  if (proposal.kind === 'targets') {
    const { calories, proteinG, carbsG, fatG } = proposal.to;
    return `(Proposed targets: ${calories} kcal, ${proteinG} g protein, ${carbsG} g carbs, ${fatG} g fat.)`;
  }
  if (proposal.kind === 'food_log') {
    const changes = proposal.changes.map(({ food, from, to }) => {
      const was = `${food} ${from.grams} g, ${from.meal} on ${from.day}`;
      return to ? `${was} → ${to.grams} g, ${to.meal} on ${to.day}` : `${was} → removed`;
    });
    return `(Proposed food log changes: ${changes.join('; ')}.)`;
  }
  if (proposal.kind === 'workouts') {
    const workouts = proposal.workouts.map((w) => {
      const settings = [
        w.rename && `renamed ${w.rename}`,
        w.toWeekdays && `on weekdays ${w.toWeekdays.join(', ')}`,
        ...(w.adjusted ?? []).map((a) => `${a.name} ${adjustedText(a)}`),
      ].filter(Boolean);
      const exercises = changesText(w);
      return `${workoutName(w.workout)}: ${[...settings, ...(exercises ? [exercises] : [])].join(', ')}`;
    });
    return `(Proposed for ${workouts.join('; ')}.)`;
  }
  if (proposal.kind === 'alternative') {
    return `(Proposed a new alternative of ${workoutName(
      proposal.workout,
    )}, ${proposal.to}, made from ${alternativeName(proposal.from)}: ${changesText(proposal)}.)`;
  }
  if (proposal.kind === 'alternative_switch') {
    return `(Proposed switching ${workoutName(proposal.workout)} from ${alternativeName(
      proposal.from,
    )} to ${alternativeName(proposal.to)}.)`;
  }
  if (proposal.kind === 'note') {
    const { from, to } = proposal;
    const day = (note: CardNote) => (note.reviewOn ? `, ask again on ${note.reviewOn}` : '');
    return `(Proposed changing the note "${from.text}" (${from.category}${day(from)}) to "${to.text}" (${to.category}${day(to)}).)`;
  }
  if (proposal.kind === 'note_archive') {
    return `(Proposed archiving the note "${proposal.text}" (${proposal.category}): ${proposal.reason}.)`;
  }
  if (proposal.kind === 'recipe') {
    const ingredients = proposal.ingredients.map((i) => `${i.name} ${i.grams} g`).join(', ');
    return `(Proposed saving the recipe "${proposal.name}", ${proposal.servings} ${proposal.servingUnit} servings: ${ingredients}.)`;
  }
  if (proposal.kind === 'favourites') {
    const foods = proposal.foods.map((f) => `${f.add ? 'add' : 'remove'} ${f.name}`).join(', ');
    return `(Proposed changing the favourites: ${foods}.)`;
  }
  if (proposal.kind === 'weight') {
    return `(Proposed logging the weight ${proposal.weightKg} kg on ${proposal.day}.)`;
  }
  if (proposal.kind === 'measurements') {
    const values = proposal.values.map((v) => `${v.kind} ${v.value}`).join(', ');
    return `(Proposed logging the body measurements on ${proposal.day}, in cm and body fat in %: ${values}.)`;
  }
  if (proposal.kind === 'new_workout') {
    const exercises = proposal.exercises
      .map((e) => `${e.name} ${e.sets} × ${targetText(e.target)}, rest ${e.restSeconds} s`)
      .join(', ');
    return `(Proposed the new workout "${proposal.name}" on weekdays ${proposal.weekdays.join(', ') || 'none'}: ${exercises}.)`;
  }
  if (proposal.kind === 'workout_archive') {
    return `(Proposed archiving ${workoutName(proposal.workout)}.)`;
  }
  if (proposal.kind === 'recipe_change') {
    const { was } = proposal;
    const ingredients = proposal.ingredients
      .map((i) => `${i.added ? 'add ' : ''}${i.name} ${i.grams} g`)
      .concat(proposal.removed.map((name) => `remove ${name}`))
      .join(', ');
    const renamed = was.name ? ` renamed from "${was.name}"` : '';
    return `(Proposed changing the recipe "${proposal.name}"${renamed}, ${proposal.servings} ${proposal.servingUnit} servings: ${ingredients}.)`;
  }
  const swaps = changesText({ swaps: proposal.swaps, removed: [], added: [] });
  return `(Proposed for ${workoutName(proposal.workout)}: ${swaps}.)`;
}

/** What changes of an exercise a workout keeps, as Bite reads it back. */
function adjustedText({ sets, target, restSeconds, setTargets }: AdjustedExercise): string {
  return [
    sets && `${sets.to} sets`,
    target && targetText(target.to),
    restSeconds && `rest ${restSeconds.to} s`,
    setTargets &&
      `own set targets ${setTargets
        .map((t) =>
          [
            t.weightKg != null && `${t.weightKg} kg`,
            t.reps && `${t.reps} reps`,
            t.seconds && `${t.seconds} s`,
          ]
            .filter(Boolean)
            .join(' × '),
        )
        .join(', ')}`,
  ]
    .filter(Boolean)
    .join(', ');
}

/** A target as Bite reads it back: a rep range, seconds or meters. */
function targetText({ reps, seconds, meters }: ProposalTarget): string {
  if (reps) return `${reps.min}-${reps.max} reps`;
  return [seconds && `${seconds} s`, meters && `${meters} m`].filter(Boolean).join(' / ');
}

/** What a card changes in a workout's exercises, as Bite reads it back. */
function changesText({ swaps, removed, added }: ExerciseChanges): string {
  return [
    ...swaps.map((swap) => `${swap.from} → ${swap.to}`),
    ...removed.map((e) => `removed ${e.name}`),
    ...added.map((e) => `added ${e.name}`),
  ].join(', ');
}

/** The card of a change a tool proposed, as its result holds it. */
function proposalOf(result: unknown): ProposalCard | undefined {
  return (result as { proposal?: ProposalCard } | null)?.proposal;
}

/** The result of a stored part of a message, when it is a tool's result. */
function resultOf(part: unknown): unknown {
  return partOfType(part, 'toolResult') ? part.result : undefined;
}

/** A message's photos or voice message, checked; never both, as a voice message goes alone. */
type Media = { photos: CheckedPhoto[]; voice?: CheckedVoice };

/** The parts that name a message's photos or voice message, once kept. */
type Stored = { images: ChatPhotoPart[]; voice?: ChatVoicePart };

/**
 * The user's message as the thread keeps it: a part per photo, by its path, or its voice message,
 * then its text, which for a voice message is what was said in it, as written down.
 */
function question(threadId: number, request: ChatRequest, stored: Stored, transcript?: string) {
  const said = request.message || transcript;
  const text = said ? [{ type: 'text', text: said }] : [];
  return {
    thread_id: threadId,
    role: 'user' as const,
    message_key: request.messageKey ?? null,
    content: [
      ...stored.images,
      ...(stored.voice ? [stored.voice] : []),
      ...text,
    ] as unknown as NonNullable<Json>,
  };
}

/**
 * Keeps the message's photos or voice message, if it has any, and saves its messages with them,
 * giving what the insert gives. What was kept of a message that could not be saved is removed
 * again, as when its thread was deleted meanwhile: its folder was queued for removal then
 * (ADR 0063), and would not be again.
 */
async function saveWithMedia<Result extends { error: unknown }>(
  context: ChatContext,
  threadId: number,
  { photos, voice }: Media,
  insert: (stored: Stored) => PromiseLike<Result>,
): Promise<Result | undefined> {
  const images = photos.length
    ? await storePhotos(context.admin, context.userId, threadId, photos)
    : [];
  if (!images) return undefined;
  const sound = voice && (await storeVoice(context.admin, context.userId, threadId, voice));
  if (voice && !sound) return undefined;
  const stored: Stored = { images, ...(sound && { voice: sound }) };
  const saved = await insert(stored);
  if (saved.error) await removeMedia(context.admin, [...images, ...(sound ? [sound] : [])]);
  return saved;
}

/** Saves a question Bite gave no answer to, and says whether it did. */
async function saveQuestion(
  context: ChatContext,
  threadId: number,
  request: Asked,
  media: Media,
  transcript: string | undefined,
): Promise<boolean> {
  const saved = await saveWithMedia(context, threadId, media, (stored) =>
    insertMessages(context, [question(threadId, request, stored, transcript)], request.keyFrom),
  );
  if (saved && !saved.error) return true;
  logError('Could not save the question', saved?.error);
  return false;
}

type NewMessage = Database['public']['Tables']['coach_messages']['Insert'];

/**
 * Saves messages to a thread, giving their ids in order, the question taking its name over from
 * the one kept earlier with it, `keyFrom`. A question whose name the thread holds all the same,
 * as one kept meanwhile by the request it was first sent with, is saved without it.
 */
async function insertMessages(context: ChatContext, messages: NewMessage[], keyFrom?: number) {
  if (keyFrom !== undefined) {
    const freed = await context.admin
      .from('coach_messages')
      .update({ message_key: null })
      .eq('id', keyFrom);
    if (freed.error) logError('Could not take the name of a question over', freed.error);
  }
  const insert = (rows: NewMessage[]) =>
    context.admin.from('coach_messages').insert(rows).select('id').order('id');
  const saved = await insert(messages);
  if (saved.error?.code !== '23505') return saved;
  return insert(messages.map((message) => ({ ...message, message_key: null })));
}

/**
 * Saves the user's message and Bite's answer to the thread, with why the answer stopped short if
 * it did, and gives Bite's message's id.
 */
async function saveTurn(
  context: ChatContext,
  threadId: number,
  request: Asked,
  media: Media,
  transcript: string | undefined,
  turn: Turn,
  interrupted: Interruption | undefined,
): Promise<number | undefined> {
  const messages = await saveWithMedia(context, threadId, media, (stored) =>
    insertMessages(
      context,
      [
        question(threadId, request, stored, transcript),
        {
          thread_id: threadId,
          role: 'bite',
          content: content(turn.trace, turn.text.trim()) as unknown as NonNullable<Json>,
          expression: turn.expression ?? 'neutral',
          model: turn.usage.model,
          input_tokens: turn.usage.input,
          cached_input_tokens: turn.usage.cached,
          output_tokens: turn.usage.output,
          thinking_tokens: turn.usage.thinking,
          interrupted: interrupted ?? null,
        },
      ],
      request.keyFrom,
    ),
  );
  if (!messages) return undefined;
  if (messages.error) return void logError('Could not save the messages', messages.error);
  return messages.data[messages.data.length - 1].id;
}

/**
 * Names the answer `messageId` as where the notes Bite saved in it came from, for the notebook to
 * open the chat there. A note left without stays in the notebook, from its chat.
 */
async function linkNotes(context: ChatContext, trace: Part[], messageId: number): Promise<void> {
  const ids = notesMade(trace, ['saved', 'asked']);
  if (!ids.length) return;
  const { error } = await context.supabase
    .from('coach_notes')
    .update({ message_id: messageId })
    .in('id', ids);
  if (error) logError('Could not link the notes to their message', error);
}

/**
 * Removes the notes asked about in an answer that could not be saved: without the message, no
 * card is left for the user's yes, and they would wait unseen. Notes Bite saved stay.
 */
async function dropAskedNotes(context: ChatContext, trace: Part[]): Promise<void> {
  const ids = notesMade(trace, ['asked']);
  if (!ids.length) return;
  const { error } = await context.supabase.from('coach_notes').delete().in('id', ids);
  if (error) logError('Could not remove the notes asked about', error);
}

/** The ids of the notes a turn's tools made, in the ways `actions` names. */
function notesMade(trace: Part[], actions: NoteCard['action'][]): number[] {
  return trace.flatMap((part) => {
    const note = part.type === 'toolResult' ? noteOf(part.result) : undefined;
    return note && actions.includes(note.action) ? [note.id] : [];
  });
}

/**
 * Drops a thread begun for a message that is not kept, and says whether it did: another request
 * may have answered in it meanwhile, and then it stays.
 */
async function dropThread(context: ChatContext, threadId: number): Promise<boolean> {
  const kept = await context.admin
    .from('coach_messages')
    .select('id')
    .eq('thread_id', threadId)
    .limit(1);
  if (kept.error || kept.data.length) {
    if (kept.error) logError('Could not read the thread to drop', kept.error);
    return false;
  }
  const dropped = await context.admin.from('coach_threads').delete().eq('id', threadId);
  if (dropped.error) logError('Could not drop an empty thread', dropped.error);
  return !dropped.error;
}

/**
 * Bite's message as it is kept: its lookups and their results, then its text, within what a
 * message may hold. Too large, the results are left out first, then the lookups.
 */
export function content(trace: Part[], text: string): Part[] {
  const answer: Part = { type: 'text', text };
  const fits = (parts: Part[]) =>
    parts.length <= MAX_PARTS &&
    new TextEncoder().encode(JSON.stringify(parts)).length <= MAX_CONTENT_BYTES;
  // A proposal's or a meal's card, or a note, is kept whatever else goes, as the chat shows it when
  // read back.
  const cards = trace.filter(isShown);
  const room = MAX_PARTS - 1 - cards.length;
  const kept: Part[] = [];
  let others = 0;
  for (const part of trace) {
    if (isShown(part)) {
      kept.push(part);
    } else if (others < room) {
      kept.push(part);
      others++;
    }
  }
  const whole = [...kept, answer];
  if (fits(whole)) return whole;
  const without = whole.map((part) =>
    part.type === 'toolResult' && !isShown(part) ? { ...part, result: { omitted: true } } : part,
  );
  return fits(without) ? without : [...cards, answer];
}

/**
 * Whether a tool's result is a card Bite may speak of, a proposal's or a meal's, which an answer
 * that speaks of one without it is told of (#386). A note is no such card.
 */
function isCardResult(result: unknown): boolean {
  return proposalOf(result) !== undefined || mealCardOf(result) !== undefined;
}

/** Whether a part is the result of a proposal, a meal card or a note, which the chat shows. */
function isShown(part: Part): boolean {
  return (
    part.type === 'toolResult' && (isCardResult(part.result) || noteOf(part.result) !== undefined)
  );
}

/**
 * An earlier message as Bite reads it: its text, a face before Bite's, as it wrote it, and a line
 * for the user's photos. The app reads the photos apart from the text too, to show them
 * (messagePhotos() in src/coach/chat-photos.ts), and the history counts them
 * (coach_message_photos()), for a message of photos alone, which has no text.
 */
function toMessage(
  row: Pick<
    Database['public']['Tables']['coach_messages']['Row'],
    'role' | 'content' | 'expression'
  >,
  cards: Map<number, MealCardState>,
): Message[] {
  const parts = partsOf(row);
  // A tool call an older answer of Bite's wrote as text is left out, so that Bite does not copy
  // it; what the user wrote is read whole.
  const said = textsOf(parts).map((text) => (row.role === 'user' ? text : withoutTextCall(text)));
  // What Bite proposed and the meals it estimated, with where they stand, so that it knows on
  // later messages, whether or not it said a word.
  const proposed = parts.flatMap((part) => {
    const result = resultOf(part);
    const proposal = proposalOf(result);
    if (proposal) return [proposalText(proposal)];
    const card = mealCardOf(result);
    if (card) return [mealCardText(card, cards.get(card.id))];
    const note = noteOf(result);
    return note ? [noteText(note)] : [];
  });
  // A message's photos and voice message reach the model in its own turn only (ADR 0062,
  // 0072): later turns read what was said in the voice message, as the message's text.
  const photos = parts.filter((part) => partOfType(part, 'image')).length;
  const voice = parts.some((part) => partOfType(part, 'audio'));
  const text = [...said.filter(Boolean), ...proposed].join('\n');
  if (row.role === 'user') {
    const heard = text ? VOICE_SENT : VOICE_UNHEARD;
    const sent = [...(photos ? [photosText(photos)] : []), ...(voice ? [heard] : [])];
    const all = [...sent, untagged(text)].filter(Boolean).join('\n');
    return all ? [{ role: 'user', parts: [{ type: 'text', text: all }] }] : [];
  }
  if (!text) return [];
  const face = marker(row.expression ?? 'neutral');
  // Bite may have repeated what the user wrote.
  return [{ role: 'model', parts: [{ type: 'text', text: `${face} ${untagged(text)}` }] }];
}

/** The parts a saved message holds. */
function partsOf(row: Pick<KeptMessage, 'content'>): Json[] {
  return Array.isArray(row.content) ? row.content : [];
}

/** The text parts' texts of a saved message's `parts`. */
function textsOf(parts: Json[]): string[] {
  return parts.flatMap((part) =>
    partOfType(part, 'text') && typeof part.text === 'string' ? [part.text] : [],
  );
}

/** Whether a saved part is an object of this type. */
function partOfType(part: unknown, type: string): part is Record<string, unknown> {
  return isObject(part) && part.type === type;
}

/** What Bite reads for a voice message in its own turn, as the voice is the message. */
const VOICE_MESSAGE = '(A voice message, heard above.)';

/** What Bite reads before what was said in an earlier voice message, in later turns. */
const VOICE_SENT = '(Sent a voice message, which said:)';

/** What Bite reads for an earlier voice message that could not be written down. */
const VOICE_UNHEARD = '(Sent a voice message that could not be written down.)';

/** Where an earlier message's photos were, as Bite reads it in later turns. */
function photosText(count: number): string {
  return count === 1 ? '(Sent a photo.)' : `(Sent ${count} photos.)`;
}

function failed(message: string, error: unknown): Response {
  logError(message, error);
  return refused('unavailable');
}

/** A refusal, with the photo it is about or what is wrong with the request, when it is told. */
function refused(
  reason: ChatRefusal,
  details: { photo?: number; issues?: Record<string, string[] | undefined> } = {},
): Response {
  return Response.json({ error: reason, ...details }, { status: STATUS[reason] });
}

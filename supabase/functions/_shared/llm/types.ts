// The language model as the Edge Functions see it (ADR 0049): our own messages, tools and events,
// which each provider translates, so that the provider can change in one place.

import type { Database } from '../database.types.ts';

/** A JSON Schema, as tools and structured output describe their data. */
export type JsonSchema = Record<string, unknown>;

/**
 * A part of a message. `signature` is the provider's opaque record of its reasoning, which it
 * needs back with the part on the next turn, as Gemini 3 does for its tool calls.
 */
export type Part =
  | { type: 'text'; text: string; signature?: string }
  /** Base64 data, sent in the request itself rather than uploaded. */
  | { type: 'image'; mimeType: string; data: string }
  | { type: 'audio'; mimeType: string; data: string }
  | {
      type: 'toolCall';
      /** The provider's id of the call, which its result names, where the provider has one. */
      id?: string;
      name: string;
      args: Record<string, unknown>;
      signature?: string;
    }
  | { type: 'toolResult'; id?: string; name: string; result: unknown };

export type Message = {
  /** The user, including the results of the tools the model called, or the model. */
  role: 'user' | 'model';
  parts: Part[];
};

/** A function the model may call, with its arguments as a JSON Schema. */
export type Tool = {
  name: string;
  description: string;
  parameters: JsonSchema;
};

/**
 * What a call is for: the feature its usage is recorded under (ADR 0051), each with its own model
 * and settings (`config.ts`).
 */
export type Task = Database['public']['Enums']['ai_feature'];

export type ModelRequest = {
  task: Task;
  /** The instructions the model follows, before the conversation. */
  system?: string;
  messages: Message[];
  tools?: Tool[];
  /** Whether the model may call the tools; 'none' asks for text, with the tools still declared. */
  toolChoice?: 'auto' | 'none';
  /** Asks for JSON in this shape instead of free text. */
  responseSchema?: JsonSchema;
  /** Where the answer is cut, reasoning included. */
  maxOutputTokens?: number;
  /**
   * Asks the task's fallback model, as when its own model has no capacity (ADR 0194); the task's
   * own model for a task without one.
   */
  fallback?: boolean;
  /**
   * Whether the caller asks the fallback should this request fail before its first part, which
   * may then be waited for less (`firstPartMs`); without, the usual wait applies.
   */
  fallbackNext?: boolean;
};

/** What a call used, which the costs are worked out from (#288). */
export type Usage = {
  /** The model asked for, not the version that answered, as a message keeps it (ADR 0050). */
  model: string;
  inputTokens: number;
  outputTokens: number;
  /** Part of the output: what the model spent reasoning before it answered. */
  thinkingTokens: number;
  /** Part of the input: what the provider read from its cache, at a lower price. */
  cachedInputTokens: number;
};

/** Why the model stopped: it was done, it ran out of tokens, or it was blocked. */
export type Finish = 'stop' | 'length' | 'blocked' | 'other';

export type ModelResponse = {
  parts: Part[];
  usage: Usage;
  finish: Finish;
};

/** The parts a stream brings as they come. */
type StreamedPart = Extract<Part, { type: 'text' | 'toolCall' }>;

/**
 * What a streamed answer brings, in order: text as it comes, tool calls, and the end. An end that
 * is not a plain stop carries the provider's own word for it in `reason`, for the logs, as
 * `finish` folds several of them into `other`.
 */
export type StreamEvent =
  StreamedPart | { type: 'done'; usage: Usage; finish: Finish; reason?: string };

/** The text of an answer's parts, without its tool calls. */
export function textOf(parts: Part[]): string {
  return parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('');
}

/** A part as a stream brings it, or nothing for a part a stream leaves out. */
export function streamedPart(part: Part): StreamedPart | undefined {
  return part.type === 'text' || part.type === 'toolCall' ? part : undefined;
}

export interface LanguageModel {
  /** The model a task runs on, or its fallback, by which its calls are priced (ADR 0051). */
  model(task: Task, fallback?: boolean): string;
  /** How many tokens the request sends, counted by the provider without answering it. */
  countTokens(request: ModelRequest): Promise<number>;
  /** The whole answer at once. */
  generate(request: ModelRequest): Promise<ModelResponse>;
  /**
   * The answer as it comes, ending with one `done` event, which says what the call used. A
   * stream left before then stops the request, and so does `signal`: what the stream waits for
   * then ends at once, with a `ModelError` that is not retryable, also while the model sends
   * nothing.
   */
  stream(request: ModelRequest, signal?: AbortSignal): AsyncIterable<StreamEvent>;
}

/** An answer whose connection ended before it did: worth another try, and billed for what came. */
export const BROKE_OFF = { status: 503, retryable: true, billed: true };

/**
 * An answer that stopped coming: worth another try, and counted as billed, as what it used is not
 * known. Without a limit a stalled stream held the Edge Function until the platform ended it, and
 * the user's place for a call with it (#796).
 */
export const STALLED = { status: 504, retryable: true, billed: true };

/**
 * A stream its caller stopped (`LanguageModel.stream`'s signal): not tried again, and billed for
 * what came, as the request reached the provider.
 */
export const STOPPED = { status: 499, retryable: false, billed: true };

/** A stream stopped before its request was sent: nothing reached the provider, so nothing is billed. */
export const STOPPED_UNSENT = { ...STOPPED, billed: false };

/**
 * A call the provider refused or failed; `retryable` for limits and passing outages. `billed` is
 * false when the provider refused the request outright, which uses nothing; otherwise the call
 * failed part-way, having used what is not known.
 */
export class ModelError extends Error {
  readonly status: number;
  readonly retryable: boolean;
  readonly billed: boolean;

  constructor(
    message: string,
    { status, retryable, billed }: { status: number; retryable: boolean; billed: boolean },
  ) {
    super(message);
    this.status = status;
    this.retryable = retryable;
    this.billed = billed;
    this.name = 'ModelError';
  }
}

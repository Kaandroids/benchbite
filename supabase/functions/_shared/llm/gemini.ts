// Gemini behind our language model (ADR 0049), through the Gemini Developer API with an API key
// or through Vertex AI (vertex.ts, ADR 0153), which take the same requests at their own addresses.
// The requests are plain REST, so that no SDK has to follow Deno.
import { isObject } from '../json.ts';
import type { ModelConfig } from './config.ts';
import {
  type Finish,
  type JsonSchema,
  type LanguageModel,
  ModelError,
  BROKE_OFF,
  STALLED,
  STOPPED,
  STOPPED_UNSENT,
  type ModelRequest,
  type ModelResponse,
  type Part,
  type StreamEvent,
  streamedPart,
  type Task,
  type Usage,
} from './types.ts';

const DEVELOPER_API = 'https://generativelanguage.googleapis.com/v1beta';

/** Where Gemini is called, and as whom: the two APIs differ in nothing else but how they count. */
export type GeminiEndpoint = {
  /** The address of a model's method, such as `generateContent`. */
  url(model: string, method: string): string;
  /** The headers that sign a request. */
  headers(): Promise<Record<string, string>>;
  /** The body of `countTokens` for what a request would send. */
  countBody(model: string, request: Record<string, unknown>): unknown;
  /** The tokens of a request that `countTokens` leaves out there, to add to its count. */
  uncounted?(request: Record<string, unknown>): number;
};

/** The Gemini Developer API with an API key, for development with test data only (ADR 0049). */
export function developerApi(apiKey: string): GeminiEndpoint {
  return {
    url: (model, method) => `${DEVELOPER_API}/models/${model}:${method}`,
    headers: () => Promise.resolve({ 'x-goog-api-key': apiKey }),
    countBody: (model, request) => ({
      generateContentRequest: { model: `models/${model}`, ...request },
    }),
  };
}

/**
 * How long an answer may take: a stream to send its first part, the model's reasoning included,
 * and each part after it; a whole answer to come.
 */
export type GeminiWaits = { firstMs: number; nextMs: number; wholeMs: number };

const WAITS: GeminiWaits = { firstMs: 45_000, nextMs: 30_000, wholeMs: 90_000 };

export type GeminiOptions = {
  endpoint: GeminiEndpoint;
  /** The model and settings of each task, or of its fallback. */
  models: (task: Task, fallback?: boolean) => ModelConfig;
  /** For tests. */
  fetch?: typeof fetch;
  /** For tests: how long an answer may take. */
  waits?: GeminiWaits;
};

// The shapes of Gemini's REST API, as far as we use them.
type GeminiPart = {
  text?: string;
  /** A summary of the model's reasoning, which is not part of the answer. */
  thought?: boolean;
  thoughtSignature?: string;
  inlineData?: { mimeType: string; data: string };
  functionCall?: { id?: string; name: string; args?: Record<string, unknown> };
  functionResponse?: { id?: string; name: string; response: Record<string, unknown> };
};

type GeminiResponse = {
  candidates?: { content?: { parts?: GeminiPart[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
    cachedContentTokenCount?: number;
  };
  /** An error the stream reports after it began, in place of an answer. */
  error?: { code?: number; message?: string };
};

export class GeminiModel implements LanguageModel {
  readonly #options: GeminiOptions;

  constructor(options: GeminiOptions) {
    this.#options = options;
  }

  model(task: Task, fallback?: boolean): string {
    return this.#options.models(task, fallback).model;
  }

  async countTokens(request: ModelRequest): Promise<number> {
    const config = this.#configOf(request);
    const { endpoint } = this.#options;
    const sent = toGeminiRequest(request, config);
    const response = await this.#post(
      config.model,
      'countTokens',
      endpoint.countBody(config.model, sent),
    );
    const body = (await response.json()) as { totalTokens?: number };
    if (typeof body.totalTokens !== 'number') {
      throw new ModelError('Gemini: countTokens gave no count', {
        status: 502,
        retryable: true,
        billed: false,
      });
    }
    return body.totalTokens + (endpoint.uncounted?.(sent) ?? 0);
  }

  async generate(request: ModelRequest): Promise<ModelResponse> {
    const stall = new Stall(this.#waits.wholeMs);
    try {
      const { model, response } = await stall.race(
        this.#call(request, 'generateContent', stall.signal),
      );
      let body: GeminiResponse;
      try {
        body = await stall.race(response.json());
      } catch (error) {
        if (error instanceof ModelError) throw error;
        // As when the connection drops before the whole answer came; what it used is unknown.
        throw new ModelError(`Gemini: the answer broke off: ${messageOf(error)}`, BROKE_OFF);
      }
      return {
        parts: answerParts(body).map(fromGeminiPart),
        usage: usageOf(body, model),
        finish: finishOf(body),
      };
    } finally {
      stall.end();
    }
  }

  async *stream(request: ModelRequest, signal?: AbortSignal): AsyncIterable<StreamEvent> {
    // Stopped before it was sent, as while its call was counted: nothing reached the model.
    if (signal?.aborted) {
      throw new ModelError('Gemini: the answer was stopped', STOPPED_UNSENT);
    }
    // The first part may take the model's reasoning; each one after it comes soon, or not at all.
    // A model whose fallback is asked next waits less for it (ADR 0194).
    const first = request.fallbackNext ? this.#configOf(request).firstPartMs : undefined;
    const stall = new Stall(first ?? this.#waits.firstMs, signal);
    let model: string;
    let last: GeminiResponse = {};
    let usage: GeminiResponse['usageMetadata'];
    let chunks: AsyncIterator<GeminiResponse> | undefined;
    try {
      let response: Response;
      ({ model, response } = await stall.race(
        this.#call(request, 'streamGenerateContent?alt=sse', stall.signal),
      ));
      chunks = serverSentEvents(response.body!)[Symbol.asyncIterator]();
      while (true) {
        let next: IteratorResult<GeminiResponse>;
        try {
          next = await stall.race(chunks.next());
        } catch (error) {
          if (error instanceof ModelError) throw error;
          throw new ModelError(`Gemini: the stream broke off: ${messageOf(error)}`, BROKE_OFF);
        }
        stall.restart(this.#waits.nextMs);
        if (next.done) {
          // A stream that ends cleanly but without its last chunk was cut off all the same.
          if (!last.candidates?.[0]?.finishReason && !last.promptFeedback?.blockReason) {
            throw new ModelError('Gemini: the stream ended before its answer did', BROKE_OFF);
          }
          break;
        }
        const chunk = next.value;
        if (chunk.error) {
          const status = chunk.error.code ?? 500;
          throw new ModelError(`Gemini: ${status} ${chunk.error.message}`, {
            status,
            retryable: isRetryable(status),
            billed: true,
          });
        }
        last = chunk;
        // Each chunk counts the whole call so far; the last one that counts is the total.
        usage = chunk.usageMetadata ?? usage;
        for (const part of answerParts(chunk)) {
          const event = streamedPart(fromGeminiPart(part));
          if (event) yield event;
        }
      }
    } finally {
      stall.end();
      // Left before its end, the stream closes its connection, so that the request stops. A stalled
      // one is aborted already, and its read may never end, which closing would wait for.
      if (stall.signal.aborted) void chunks?.return?.().catch(() => {});
      else await chunks?.return?.();
    }
    const finish = finishOf(last);
    const reason = last.candidates?.[0]?.finishReason ?? last.promptFeedback?.blockReason;
    yield {
      type: 'done',
      usage: usageOf({ ...last, usageMetadata: usage }, model),
      finish,
      ...(finish !== 'stop' && reason && { reason }),
    };
  }

  get #waits(): GeminiWaits {
    return this.#options.waits ?? WAITS;
  }

  #configOf(request: ModelRequest): ModelConfig {
    return this.#options.models(request.task, request.fallback);
  }

  async #call(request: ModelRequest, method: string, signal?: AbortSignal) {
    const config = this.#configOf(request);
    const response = await this.#post(
      config.model,
      method,
      toGeminiRequest(request, config),
      signal,
    );
    return { model: config.model, response };
  }

  async #post(
    model: string,
    method: string,
    body: unknown,
    signal?: AbortSignal,
  ): Promise<Response> {
    const { endpoint } = this.#options;
    const response = await (this.#options.fetch ?? fetch)(endpoint.url(model, method), {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(await endpoint.headers()) },
      body: JSON.stringify(body),
      signal,
    });
    if (!response.ok) throw await modelError(response);
    return response;
  }
}

/**
 * A limit on how long an answer may take, which aborts its request once passed: what it races then
 * throws a stalled model error, also where the connection would not notice the abort. The caller's
 * `stop` aborts it at once, with a stopped one (#806).
 */
class Stall {
  readonly #abort = new AbortController();
  readonly #stalled: Promise<never>;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #stopped = false;
  readonly #stop?: AbortSignal;
  readonly #onStop = () => {
    this.#stopped = true;
    this.#abort.abort();
  };

  constructor(ms: number, stop?: AbortSignal) {
    this.#stalled = new Promise((_, reject) => {
      this.#abort.signal.addEventListener('abort', () =>
        reject(
          this.#stopped
            ? new ModelError('Gemini: the answer was stopped', STOPPED)
            : new ModelError('Gemini: the answer stalled', STALLED),
        ),
      );
    });
    // Each race handles it; one that is never raced must not be an unhandled rejection.
    this.#stalled.catch(() => {});
    this.restart(ms);
    this.#stop = stop;
    if (stop?.aborted) this.#onStop();
    else stop?.addEventListener('abort', this.#onStop, { once: true });
  }

  get signal(): AbortSignal {
    return this.#abort.signal;
  }

  /** The limit starts again, from now. */
  restart(ms: number) {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.#abort.abort(), ms);
  }

  race<T>(work: Promise<T>): Promise<T> {
    return Promise.race([work, this.#stalled]);
  }

  end() {
    clearTimeout(this.#timer);
    this.#stop?.removeEventListener('abort', this.#onStop);
  }
}

/**
 * What Gemini blocks, for every task alike (ADR 0228): harassment, hate speech, sexually explicit
 * and dangerous content of a medium probability or more. Said in each request, as the newer models
 * block nothing by default. Not lower, as Bite talks of weight, food, the body and training all day,
 * which a stricter filter could take for harm. Without `method`, which the Developer API refuses.
 */
export const SAFETY_SETTINGS = [
  'HARM_CATEGORY_HARASSMENT',
  'HARM_CATEGORY_HATE_SPEECH',
  'HARM_CATEGORY_SEXUALLY_EXPLICIT',
  'HARM_CATEGORY_DANGEROUS_CONTENT',
].map((category) => ({ category, threshold: 'BLOCK_MEDIUM_AND_ABOVE' }));

/** Our request in Gemini's terms. */
function toGeminiRequest(request: ModelRequest, config: ModelConfig) {
  return {
    ...(request.system && { systemInstruction: { parts: [{ text: request.system }] } }),
    contents: request.messages.map((message) => ({
      role: message.role,
      parts: message.parts.map(toGeminiPart),
    })),
    ...(request.tools?.length && {
      tools: [
        {
          functionDeclarations: request.tools.map((tool) => ({
            name: tool.name,
            description: tool.description,
            parametersJsonSchema: tool.parameters,
          })),
        },
      ],
    }),
    ...(request.toolChoice === 'none' && {
      toolConfig: { functionCallingConfig: { mode: 'NONE' } },
    }),
    safetySettings: SAFETY_SETTINGS,
    generationConfig: {
      thinkingConfig: { thinkingLevel: config.thinking },
      ...(request.maxOutputTokens && { maxOutputTokens: request.maxOutputTokens }),
      ...(request.responseSchema && {
        responseMimeType: 'application/json',
        responseJsonSchema: geminiSchema(request.responseSchema),
      }),
    },
  };
}

function toGeminiPart(part: Part): GeminiPart {
  switch (part.type) {
    case 'text':
      return { text: part.text, ...(part.signature && { thoughtSignature: part.signature }) };
    case 'image':
    case 'audio':
      return { inlineData: { mimeType: part.mimeType, data: part.data } };
    case 'toolCall':
      return {
        functionCall: { ...(part.id && { id: part.id }), name: part.name, args: part.args },
        ...(part.signature && { thoughtSignature: part.signature }),
      };
    case 'toolResult':
      return {
        functionResponse: {
          ...(part.id && { id: part.id }),
          name: part.name,
          // Gemini takes an object; anything else is wrapped in one.
          response: isObject(part.result) ? part.result : { result: part.result },
        },
      };
  }
}

function fromGeminiPart(part: GeminiPart): Part {
  const signature = part.thoughtSignature ? { signature: part.thoughtSignature } : {};
  if (part.functionCall) {
    const { id, name, args } = part.functionCall;
    return { type: 'toolCall', ...(id && { id }), name, args: args ?? {}, ...signature };
  }
  if (part.inlineData) {
    const { mimeType, data } = part.inlineData;
    return { type: mimeType.startsWith('audio/') ? 'audio' : 'image', mimeType, data };
  }
  return { type: 'text', text: part.text ?? '', ...signature };
}

/** The parts of the answer, without summaries of the model's reasoning. */
function answerParts(response: GeminiResponse): GeminiPart[] {
  return (response.candidates?.[0]?.content?.parts ?? []).filter((part) => !part.thought);
}

function usageOf(response: GeminiResponse, model: string): Usage {
  const usage = response.usageMetadata ?? {};
  const thinkingTokens = usage.thoughtsTokenCount ?? 0;
  return {
    // The model asked for, not the version Gemini says answered.
    model,
    inputTokens: usage.promptTokenCount ?? 0,
    // Gemini counts the reasoning apart from the answer, but bills both as output.
    outputTokens: (usage.candidatesTokenCount ?? 0) + thinkingTokens,
    thinkingTokens,
    cachedInputTokens: usage.cachedContentTokenCount ?? 0,
  };
}

function finishOf(response: GeminiResponse): Finish {
  if (response.promptFeedback?.blockReason) return 'blocked';
  switch (response.candidates?.[0]?.finishReason) {
    case undefined:
    case 'STOP':
      return 'stop';
    case 'MAX_TOKENS':
      return 'length';
    case 'SAFETY':
    case 'RECITATION':
    case 'BLOCKLIST':
    case 'PROHIBITED_CONTENT':
    case 'SPII':
    case 'IMAGE_SAFETY':
      return 'blocked';
    default:
      return 'other';
  }
}

/** The JSON of each event of a server-sent event stream, as `alt=sse` sends them. */
async function* serverSentEvents(body: ReadableStream<Uint8Array>): AsyncIterable<GeminiResponse> {
  let buffer = '';
  for await (const text of body.pipeThrough(new TextDecoderStream())) {
    // On the whole buffer, as a read can end between the two characters of a line break.
    buffer = (buffer + text).replaceAll('\r\n', '\n');
    let end;
    while ((end = buffer.indexOf('\n\n')) !== -1) {
      const event = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const data = eventData(event);
      if (data) yield JSON.parse(data);
    }
  }
  // The last event, if the stream ended without a blank line after it.
  const data = eventData(buffer);
  if (data) yield JSON.parse(data);
}

function eventData(event: string): string {
  return event
    .split('\n')
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trimStart())
    .join('\n');
}

async function modelError(response: Response): Promise<ModelError> {
  const body = await response.json().catch(() => undefined);
  const message = body?.error?.message ?? response.statusText;
  // Refused before answering, which Gemini does not bill.
  return new ModelError(`Gemini: ${response.status} ${message}`, {
    status: response.status,
    retryable: isRetryable(response.status),
    billed: false,
  });
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Too many requests and passing outages are worth another try; a wrong request is not. */
export function isRetryable(status: number): boolean {
  return status === 429 || status >= 500;
}

/**
 * A response schema as Gemini takes it: without `$schema` and defaults, with an exclusive bound as an inclusive
 * one, which is all its structured output knows, and with a string's length limits also in its
 * description, as Gemini ignores `minLength` and `maxLength` but the model reads descriptions.
 * What the model then answers is checked against the full schema all the same.
 */
export function geminiSchema(schema: JsonSchema): JsonSchema {
  const translated: JsonSchema = {};
  for (const [key, value] of Object.entries(schema)) {
    // Not keywords of Gemini's structured output.
    if (key === '$schema' || key === 'default') continue;
    if (key === 'exclusiveMinimum') translated.minimum ??= value;
    else if (key === 'exclusiveMaximum') translated.maximum ??= value;
    else if (key === 'properties' && isObject(value)) {
      translated.properties = Object.fromEntries(
        Object.entries(value).map(([name, property]) => [
          name,
          isObject(property) ? geminiSchema(property) : property,
        ]),
      );
    } else if (key === 'items' && isObject(value)) translated.items = geminiSchema(value);
    else translated[key] = value;
  }
  if (schema.type === 'string' && typeof schema.maxLength === 'number') {
    const limit = `At most ${schema.maxLength} characters.`;
    translated.description = schema.description ? `${schema.description} ${limit}` : limit;
  }
  return translated;
}

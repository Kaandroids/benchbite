// A language model for tests, which answers from a script and keeps the requests it was sent, so
// that no test calls a real model (ADR 0049).
import {
  type LanguageModel,
  ModelError,
  STOPPED,
  STOPPED_UNSENT,
  type ModelRequest,
  type ModelResponse,
  type StreamEvent,
  streamedPart,
  type Task,
  type Usage,
} from './types.ts';

/**
 * A turn of the script: the response itself, the parts of an answer that stopped, or `STALLS`, an
 * answer that never comes until its stream's signal stops it, for `stream()` only.
 */
export type FakeTurn = ModelResponse | ModelResponse['parts'] | typeof STALLS;

export const STALLS = 'stalls';

export const FAKE_USAGE: Usage = {
  model: 'fake',
  inputTokens: 10,
  outputTokens: 5,
  thinkingTokens: 0,
  cachedInputTokens: 0,
};

export class FakeModel implements LanguageModel {
  readonly requests: ModelRequest[] = [];
  readonly #turns: FakeTurn[];

  /** Each call takes the next turn of the script; a call after the last one throws. */
  constructor(...turns: FakeTurn[]) {
    this.#turns = turns;
  }

  model(_task: Task, fallback?: boolean): string {
    return fallback ? 'fake-fallback' : 'fake';
  }

  countTokens(_request: ModelRequest): Promise<number> {
    return Promise.resolve(FAKE_USAGE.inputTokens);
  }

  generate(request: ModelRequest): Promise<ModelResponse> {
    const turn = this.#next(request);
    if (turn === STALLS) throw new Error('FakeModel: STALLS is for stream() only');
    return Promise.resolve(turn);
  }

  async *stream(request: ModelRequest, signal?: AbortSignal): AsyncIterable<StreamEvent> {
    // As a real model: stopped before it was sent, nothing reached it.
    if (signal?.aborted) {
      throw new ModelError('Fake: the answer was stopped', STOPPED_UNSENT);
    }
    const turn = this.#next(request);
    if (turn === STALLS) {
      await new Promise<void>((resolve) =>
        signal?.addEventListener('abort', () => resolve(), { once: true }),
      );
      throw new ModelError('Fake: the answer was stopped', STOPPED);
    }
    const { parts, usage, finish } = turn;
    for (const part of parts) {
      const event = streamedPart(part);
      if (event) yield event;
    }
    yield { type: 'done', usage, finish };
  }

  #next(request: ModelRequest): ModelResponse | typeof STALLS {
    this.requests.push(request);
    const turn = this.#turns.shift();
    if (!turn) throw new Error(`FakeModel: no turn left for request ${this.requests.length}`);
    if (turn === STALLS) return turn;
    return Array.isArray(turn) ? { parts: turn, usage: FAKE_USAGE, finish: 'stop' } : turn;
  }
}

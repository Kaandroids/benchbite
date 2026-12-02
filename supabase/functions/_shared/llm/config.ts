// Which model each task uses, and how (ADR 0049). Kept apart from the code that calls them, so
// that moving a task to another model is a change here, or in the environment, alone.
import type { Task } from './types.ts';

export type Thinking = 'minimal' | 'low' | 'medium' | 'high';

export type ModelConfig = {
  model: string;
  /** How much the model reasons before it answers. */
  thinking: Thinking;
  /**
   * How long the first part of a streamed answer may take while a fallback would be asked after
   * it (`ModelRequest.fallbackNext`): shorter than the usual wait, as the fallback is asked then
   * (ADR 0194). Without a fallback to ask next, the usual wait applies.
   */
  firstPartMs?: number;
};

/**
 * Chat runs on Flash, which makes its tool calls as calls, where Flash-Lite wrote some as text
 * (ADR 0173); writing down a voice note stays on Flash-Lite, the cheaper model, as it calls no
 * tools. A meal photo and the reviews run on Flash too, which reads photos and writes longer texts
 * better (#289).
 * `LLM_MODEL_<TASK>` overrides a model, such as `LLM_MODEL_COACH_CHAT=gemini-3.5-flash-lite`; the
 * model needs a price (ADR 0051).
 */
export const MODELS: Record<Task, ModelConfig> = {
  coach_chat: { model: 'gemini-3.8-flash', thinking: 'low', firstPartMs: 20_000 },
  coach_voice: { model: 'gemini-3.5-flash-lite', thinking: 'low' },
  meal_photo: { model: 'gemini-3.8-flash', thinking: 'low' },
  review: { model: 'gemini-3.8-flash', thinking: 'medium' },
};

/**
 * The model a task falls back to when its own has no capacity (ADR 0194): Gemini 3.5 Flash for the
 * chat, a step below 3.8 Flash, which Vertex AI serves in the EU from its own capacity and keeps
 * until May 2027 at least. `LLM_FALLBACK_<TASK>` overrides it; the model needs a price too.
 */
export const FALLBACKS: Partial<Record<Task, ModelConfig>> = {
  coach_chat: { model: 'gemini-3.5-flash', thinking: 'low' },
};

/** Where the settings are read from: `Deno.env`, or a stand-in in tests. */
export type Env = { get(name: string): string | undefined };

/**
 * A task's model and settings, or its fallback's, with the environment's model where it names one.
 * A task without a fallback gives its own model either way.
 */
export function modelFor(task: Task, env: Env, fallback = false): ModelConfig {
  const backup = fallback ? FALLBACKS[task] : undefined;
  const config = backup ?? MODELS[task];
  const model = env.get(`LLM_${backup ? 'FALLBACK' : 'MODEL'}_${task.toUpperCase()}`)?.trim();
  return model ? { ...config, model } : config;
}

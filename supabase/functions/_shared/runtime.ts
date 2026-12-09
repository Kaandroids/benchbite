// The Edge Runtime around a function's handler.

/**
 * Keeps the Edge Function's worker alive until `work` is done, also after its response ended, as
 * when the app closed a stream.
 */
export function keepAlive<T>(work: Promise<T>): Promise<T> {
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil(work: Promise<unknown>): void } })
    .EdgeRuntime;
  runtime?.waitUntil(work);
  return work;
}

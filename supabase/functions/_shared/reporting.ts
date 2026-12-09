// Reporting the Edge Functions' errors to Sentry (#556, ADR 0215), in its EU region, as the app's
// are (ADR 0149). Only what tells where the code failed goes: no user, no request, and no text that
// could hold someone's data, as a function's errors may quote a weight, a meal or what was said to
// Bite. Without SENTRY_DSN, as locally and in tests, nothing is sent.
import * as Sentry from '@sentry/deno';
import type { ErrorEvent, Exception } from '@sentry/deno';

import { maskText } from './mask.ts';

/** Whether Sentry was started: undefined until the first report decides it. */
let started: boolean | undefined;

/** The DSN reports go to, or none: tests run without access to the environment. */
function sentryDsn(): string | undefined {
  try {
    return Deno.env.get('SENTRY_DSN') || undefined;
  } catch {
    return undefined;
  }
}

/** Starts Sentry on the first report, if the function has a DSN. */
function start(): boolean {
  if (started !== undefined) return started;
  const dsn = sentryDsn();
  started = Boolean(dsn);
  if (dsn) {
    Sentry.init({
      dsn,
      environment: 'production',
      // A runtime serves many requests, and the SDK cannot keep them apart: its integrations would
      // carry one request's breadcrumbs and context into another's report. Without them, nothing
      // of the request or the person is collected. Errors only, as in the app: no tracing, no logs.
      defaultIntegrations: false,
      tracesSampleRate: 0,
      beforeSend: scrubEvent,
      beforeBreadcrumb: () => null,
    });
  }
  return started;
}

function scrubException(exception: Exception): Exception {
  return { ...exception, value: exception.value ? maskText(exception.value) : exception.value };
}

/**
 * An event with only what tells where the code failed: its exceptions, masked, with their stack
 * traces. The user, the request, extra data, the server's name and any breadcrumb are dropped.
 */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  const {
    user: _user,
    request: _request,
    extra: _extra,
    server_name: _server,
    breadcrumbs: _breadcrumbs,
    ...kept
  } = event;
  return {
    ...kept,
    message: kept.message ? maskText(kept.message) : kept.message,
    exception: kept.exception && {
      ...kept.exception,
      values: kept.exception.values?.map(scrubException),
    },
  };
}

/** What failed as an Error: a database's error is an object with a code and a message. */
function toError(error: unknown): Error {
  if (error instanceof Error) return error;
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  const text = [code, message].filter((part) => typeof part === 'string' && part).join(': ');
  return new Error(text || String(error));
}

/** Sends what Sentry holds without holding up the answer, which the runtime lets finish first. */
function flush() {
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil(promise: Promise<unknown>): void } })
    .EdgeRuntime;
  const sent = Sentry.flush(2000);
  if (runtime) runtime.waitUntil(sent);
}

/** Reports an error, with `what` the code was doing, masked, as the tag that tells reports apart. */
export function reportError(what: string, error: unknown): void {
  if (!start()) return;
  Sentry.withScope((scope) => {
    scope.setTag('where', maskText(what));
    Sentry.captureException(toError(error));
  });
  flush();
}

/** Reports something that went wrong without an error to show for it, as a secret not set. */
export function reportProblem(what: string): void {
  if (!start()) return;
  Sentry.withScope((scope) => {
    scope.setTag('where', maskText(what));
    Sentry.captureMessage(maskText(what), 'error');
  });
  flush();
}

/** A function's entry, as it exports it: Edge Runtime calls its fetch with each request. */
type Entry = { fetch: (req: Request) => Response | Promise<Response> };

/** A function's entry, with an error its fetch throws reported before it reaches the runtime. */
export function reported(entry: Entry): Entry {
  return {
    fetch: async (req) => {
      try {
        return await entry.fetch(req);
      } catch (error) {
        reportError('An unhandled error', error);
        throw error;
      }
    },
  };
}

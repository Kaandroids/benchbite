// The Supabase client as the Edge Functions use it, with the generated database types.
import type { SupabaseContext } from '@supabase/server';

import type { Database } from './database.types.ts';
import { reportError } from './reporting.ts';

export type Client = SupabaseContext<Database>['supabase'];

/**
 * Logs a failed call by its code and message only, and reports it (ADR 0215): the details of some
 * errors repeat the row, which can hold the user's health data. `details` are logged, not reported,
 * so that `what` stays the same for one kind of failure, which groups it as one issue.
 */
export function logError(what: string, error: unknown, details?: Record<string, unknown>): void {
  const { code, message } = (error ?? {}) as { code?: string; message?: string };
  console.error(what, { ...details, code, message: message ?? String(error) });
  reportError(what, error);
}

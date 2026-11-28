import { FunctionsHttpError } from '@supabase/supabase-js';

import { functionRefusal } from './errors';
import { supabase } from './supabase';

/** Whether a refusal is the screen's to explain, which reportError() then leaves out. */
export type ExpectedRefusal = (reason: string, status: number) => boolean;

/** An Edge Function's answer that it did not do what was asked, with its reason. */
export class FunctionRefusal extends Error {
  /** A refusal the screen explains, which reportError() leaves out. */
  readonly expected: boolean;

  constructor(
    readonly reason: string,
    readonly status: number,
    expected: ExpectedRefusal,
  ) {
    super(`The function refused: ${reason}`);
    this.expected = expected(reason, status);
  }
}

/**
 * Calls an Edge Function, throwing a FunctionRefusal with its reason when it refuses, and
 * Supabase's own error when it cannot be reached.
 */
export async function callFunction(
  name: string,
  body: Record<string, unknown> | undefined,
  expected: ExpectedRefusal,
): Promise<void> {
  const { error } = await supabase.functions.invoke(name, { body });
  if (error instanceof FunctionsHttpError) {
    const context = error.context as Response;
    const answer: unknown = await context.json().catch(() => null);
    throw new FunctionRefusal(functionRefusal(answer) ?? 'unknown', context.status, expected);
  }
  if (error) {
    throw error;
  }
}

// The connector's MCP server (#847, ADR 0205): an assistant the user connected, such as Claude or
// ChatGPT, reads the user's training and eating with Bite's read tools (ADR 0208). Only an
// assistant's token gets in, and only while the user has premium; every tool reads with that
// token, so row level security keeps it to the user's own rows.
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';

import { type Claims, isAssistantToken } from '../_shared/app_user.ts';
import { DAY, daysBetween } from '../_shared/coach/day.ts';
import { bodyWeightUnit, READ_TOOLS, type ReadContext } from '../_shared/coach/read_tools.ts';
import { type WeightUnit } from '../_shared/coach/units.ts';
import { type Language, LANGUAGES, languageOf } from '../_shared/prompt.ts';
import { type Client, logError } from '../_shared/supabase.ts';
import { INSTRUCTIONS } from './instructions.ts';
import { TOOL_TITLES } from './titles.ts';
import { WRITE_TOOLS } from './write_tools.ts';

export type McpDeps = {
  /** The client acting with the assistant's token. */
  supabase: Client;
  claims: Claims;
  /** Today, YYYY-MM-DD, when the assistant gives none; the date in UTC by default. */
  today?: string;
};

/** What a tool answers when the user has no premium (anymore). */
export const NO_PREMIUM =
  "The user's Benchbite Premium has ended, and connecting an assistant comes with it. They can start it again in the Benchbite app.";

/**
 * The language the libraries' foods and exercises are named and searched in: the one the account
 * was made in, if it was made with email, else English. Apple and Google sign-ups keep none, and the
 * app keeps the language picked in its settings on the device.
 */
const languageFromClaims = (claims: Claims): Language =>
  languageOf((claims?.user_metadata as { locale?: unknown } | undefined)?.locale);

/**
 * What every tool of the connector takes beside its own arguments: the assistant knows the
 * language it speaks with the user and the user's date, which the server does not.
 */
const CONNECTOR_ARGS = {
  language: z
    .enum(LANGUAGES)
    .optional()
    .describe(
      "The language you speak with the user, which foods and exercises are searched and named in. Without it, the one the user's account was made in, else English.",
    ),
  today: DAY.optional().describe(
    "The user's date today, YYYY-MM-DD, in their time zone, which tells a missed workout from one still to come. Without it, the date in UTC.",
  ),
};

/** Why a tool answers nothing: every reason the assistant can get back. */
export type ToolFailure = {
  error: string;
  reason: 'no_premium' | 'not_allowed' | 'unavailable';
};

/** What every tool answers once the user's premium has ended. */
const NO_PREMIUM_FAILURE: ToolFailure = { error: NO_PREMIUM, reason: 'no_premium' };

/**
 * What a tool that failed answers: a reason the assistant can act on and tell the user, never the
 * database's own message, which can name tables or repeat the user's data.
 */
export function failure(error: unknown): ToolFailure {
  const code = (error as { code?: unknown } | null)?.code;
  return code === '42501'
    ? {
        error: "Benchbite does not let the connector do this. It is Benchbite's to fix.",
        reason: 'not_allowed',
      }
    : {
        error: 'The data could not be read just now. Try again in a moment.',
        reason: 'unavailable',
      };
}

/**
 * Every tool, with what the assistant is told it does: the reads only read; the writes change the
 * user's data, which the assistant asks the user about first, and some undo or remove something.
 */
export const TOOLS = [
  ...READ_TOOLS.map((tool) => ({
    tool,
    annotations: {
      title: TOOL_TITLES[tool.name],
      readOnlyHint: true,
      destructiveHint: false,
      openWorldHint: false,
    },
  })),
  ...WRITE_TOOLS.map(({ tool, destructive }) => ({
    tool,
    annotations: {
      title: TOOL_TITLES[tool.name],
      readOnlyHint: false,
      destructiveHint: destructive,
      idempotentHint: false,
      openWorldHint: false,
    },
  })),
];

/** Whether a tool answered a refusal, `{ error }`, rather than what it was asked for. */
const isRefusal = (result: unknown): boolean =>
  typeof result === 'object' && result !== null && !Array.isArray(result) && 'error' in result;

/** A tool's answer: its value as JSON text, marked when it is an error. */
const toolResult = (value: unknown, isError = false) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(value) }],
  ...(isError && { isError }),
});

/**
 * The unit the user shows workout weights in: the profile's, which the app shows workouts in too,
 * kg unless it says otherwise, or when it cannot be read, which no tool fails for.
 */
function workoutUnitOf(supabase: Client): Promise<WeightUnit> {
  return bodyWeightUnit(supabase).catch((error) => {
    logError('Could not read the unit of the profile', error);
    return 'kg' as const;
  });
}

/** Answers one HTTP request of the MCP protocol. */
export function handleMcpRequest(req: Request, deps: McpDeps): Promise<Response> {
  if (!isAssistantToken(deps.claims)) {
    return Promise.resolve(Response.json({ error: 'assistants_only' }, { status: 403 }));
  }
  const serverToday = deps.today ?? new Date().toISOString().slice(0, 10);
  // Read once a request, and only when a tool asks: listing the tools needs neither.
  let workoutUnit: Promise<WeightUnit> | undefined;
  let premium: Promise<boolean> | undefined;
  const contextOf = async (given: {
    language?: Language;
    today?: string;
  }): Promise<ReadContext> => ({
    supabase: deps.supabase,
    language: given.language ?? languageFromClaims(deps.claims),
    workoutUnit: await (workoutUnit ??= workoutUnitOf(deps.supabase)),
    today: given.today ?? serverToday,
  });
  const hasPremium = () =>
    (premium ??= Promise.resolve(deps.supabase.rpc('has_premium')).then(({ data, error }) => {
      if (error) throw error;
      return data === true;
    }));

  const handler = createMcpHandler(() => {
    const server = new McpServer(
      { name: 'benchbite', version: '1.0.0' },
      { instructions: INSTRUCTIONS },
    );
    for (const { tool, annotations } of TOOLS) {
      server.registerTool(
        tool.name,
        {
          title: annotations.title,
          description: tool.description,
          inputSchema: (tool.args as z.ZodObject).safeExtend(CONNECTOR_ARGS),
          annotations,
        },
        async (args: unknown) => {
          const { language, today, ...own } = args as { language?: Language; today?: string };
          // The user's date is a day either side of the server's at most, as the app's is
          // (assert_device_today()): the days a meal can still be changed on count from it.
          if (today && Math.abs(daysBetween(serverToday, today)) > 1) {
            return toolResult({ error: "Give the user's own date as today." }, true);
          }
          try {
            if (!(await hasPremium())) {
              return toolResult(NO_PREMIUM_FAILURE, true);
            }
            const result = await tool.call(own, await contextOf({ language, today }));
            // A tool's refusal, as wrong arguments or a day that cannot be logged, is an error the
            // assistant can correct.
            return toolResult(result, isRefusal(result));
          } catch (error) {
            logError(`The tool ${tool.name} failed`, error);
            return toolResult(failure(error), true);
          }
        },
      );
    }
    return server;
  });
  return handler.fetch(req);
}

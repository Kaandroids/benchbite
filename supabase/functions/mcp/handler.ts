// The connector's MCP server (#847, ADR 0205): an assistant the user connected, such as Claude or
// ChatGPT, reads the user's training and eating with Bite's read tools (ADR 0208). Only an
// assistant's token gets in, and only while the user has premium; every tool reads with that
// token, so row level security keeps it to the user's own rows.
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';

import { READ_TOOLS, type ReadContext } from '../_shared/coach/read_tools.ts';
import { type WeightUnit } from '../_shared/coach/units.ts';
import { LANGUAGES, type Language } from '../_shared/prompt.ts';
import { type Client, logError } from '../_shared/supabase.ts';

/** The claims of the token, as withSupabase verified them. */
export type Claims = { role?: string; [claim: string]: unknown } | null;

export type McpDeps = {
  /** The client acting with the assistant's token. */
  supabase: Client;
  claims: Claims;
  /** Today, YYYY-MM-DD; the day in UTC by default, as the server knows no time zone. */
  today?: string;
};

/** What a tool answers when the user has no premium (anymore). */
export const NO_PREMIUM =
  "The user's Benchbite Premium has ended, and connecting an assistant comes with it. They can start it again in the Benchbite app.";

/** Whether a token is an assistant's: given by Auth's OAuth server to a client (ADR 0207). */
export const isAssistantToken = (claims: Claims): boolean =>
  claims?.role === 'assistant' && typeof claims.client_id === 'string';

/** The language the user chose in the app, which the libraries' names are given in. */
function languageOf(claims: Claims): Language {
  const metadata = claims?.user_metadata as { locale?: unknown } | undefined;
  const locale = typeof metadata?.locale === 'string' ? metadata.locale.slice(0, 2) : '';
  return (LANGUAGES as readonly string[]).includes(locale) ? (locale as Language) : 'en';
}

/** The unit the user shows workout weights in, kg unless the profile says otherwise. */
async function workoutUnitOf(supabase: Client): Promise<WeightUnit> {
  const { data, error } = await supabase.from('profiles').select('weight_unit').maybeSingle();
  if (error) logError('Could not read the unit of the profile', error);
  return data?.weight_unit ?? 'kg';
}

/** Answers one HTTP request of the MCP protocol. */
export function handleMcpRequest(req: Request, deps: McpDeps): Promise<Response> {
  if (!isAssistantToken(deps.claims)) {
    return Promise.resolve(Response.json({ error: 'assistants_only' }, { status: 403 }));
  }
  const today = deps.today ?? new Date().toISOString().slice(0, 10);
  // Read once a request, and only when a tool asks: listing the tools needs neither.
  let context: Promise<ReadContext> | undefined;
  let premium: Promise<boolean> | undefined;
  const contextOf = () =>
    (context ??= workoutUnitOf(deps.supabase).then((workoutUnit) => ({
      supabase: deps.supabase,
      language: languageOf(deps.claims),
      workoutUnit,
      today,
    })));
  const hasPremium = () =>
    (premium ??= Promise.resolve(deps.supabase.rpc('has_premium')).then(({ data, error }) => {
      if (error) throw error;
      return data === true;
    }));

  const handler = createMcpHandler(() => {
    const server = new McpServer({ name: 'benchbite', version: '1.0.0' });
    for (const tool of READ_TOOLS) {
      server.registerTool(
        tool.name,
        {
          description: tool.description,
          inputSchema: tool.args,
          annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
        },
        async (args: unknown) => {
          const text = (value: unknown, isError = false) => ({
            content: [{ type: 'text' as const, text: JSON.stringify(value) }],
            ...(isError && { isError }),
          });
          try {
            if (!(await hasPremium())) return text({ error: NO_PREMIUM }, true);
            return text(await tool.call(args, await contextOf()));
          } catch (error) {
            logError(`The tool ${tool.name} failed`, error);
            return text({ error: 'The data could not be read just now.' }, true);
          }
        },
      );
    }
    return server;
  });
  return handler.fetch(req);
}

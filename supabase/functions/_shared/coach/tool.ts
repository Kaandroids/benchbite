// How a coach tool is defined, Bite's and the connector's (ADR 0052, ADR 0205): its name, what the
// model is told, its arguments as a schema the calls are checked against, and what it does.
import { z } from 'zod';

import type { CardFeature, CoachToolName, ProposalCard } from './chat.ts';

export type CoachTool<A extends z.ZodType, Context, Name extends string = CoachToolName> = {
  /**
   * Bite's: one of the names the app knows (`COACH_TOOLS`), which it says what Bite is doing by.
   * The connector's own are its to name.
   */
  name: Name;
  /** The kind of proposal it makes, if it proposes a change, whose card the app must show. */
  proposes?: ProposalCard['kind'];
  /**
   * Bite's: the card it makes, which only builds that list it show (ADR 0211); a tool of the same
   * name without it is offered to the others.
   */
  needs?: CardFeature;
  description: string;
  /** The arguments, which the model is told of and its calls are checked against. */
  args: A;
  run: (args: z.infer<A>, context: Context) => Promise<unknown>;
};

/**
 * A tool with a way to call it with arguments not checked yet, checked against its own schema,
 * so that a list of tools of different arguments calls each without a cast. Arguments that are
 * wrong say so in the result, for the model to correct.
 */
export const defineTool = <A extends z.ZodType, Context, Name extends string = CoachToolName>(
  definition: CoachTool<A, Context, Name>,
) => ({
  ...definition,
  call: (args: unknown, context: Context): Promise<unknown> => {
    const parsed = definition.args.safeParse(args);
    if (!parsed.success) return Promise.resolve({ error: z.prettifyError(parsed.error) });
    return definition.run(parsed.data, context);
  },
});

// The app's functions answer only the app's own users (#857, ADR 0207). A token Auth's OAuth server
// issues to an assistant is the user's too, with the assistant's client_id and the role
// `assistant`, and withSupabase's user mode checks only that a token is signed: so each function
// for the app refuses such a token itself, before it does anything as the user or the service role.

/** The claims this needs, as withSupabase hands them on. */
type Claims = { role?: string; [claim: string]: unknown } | null;

/** Whether a token is one the app signed in with: a user's, guests' included, not an assistant's. */
export const isAppToken = (claims: Claims): boolean =>
  claims?.role === 'authenticated' && claims.client_id === undefined;

/** A handler that only runs for the app's own tokens, and answers 403 to any other. */
export function appUsersOnly<Context extends { jwtClaims: Claims }>(
  handler: (req: Request, ctx: Context) => Response | Promise<Response>,
): (req: Request, ctx: Context) => Promise<Response> {
  return async (req, ctx) =>
    isAppToken(ctx.jwtClaims)
      ? await handler(req, ctx)
      : Response.json({ error: 'app_users_only' }, { status: 403 });
}

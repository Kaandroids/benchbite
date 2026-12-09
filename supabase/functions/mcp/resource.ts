// The address the connector's MCP server goes by (ADR 0216).

/**
 * The address assistants call the server at, as its OAuth metadata names it: the short address
 * in MCP_RESOURCE_URL, which the website forwards to the function, or, without it, none, so that
 * the address the request came to is used, as locally.
 */
export function resourceUrl(
  env: (name: string) => string | undefined = readEnv,
): string | undefined {
  const url = env('MCP_RESOURCE_URL')?.trim();
  return url ? url.replace(/\/$/, '') : undefined;
}

function readEnv(name: string): string | undefined {
  try {
    return Deno.env.get(name);
  } catch {
    return undefined;
  }
}

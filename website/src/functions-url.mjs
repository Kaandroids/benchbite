// The address of the Supabase Edge Functions that the forms post to (ADR 0094), and the connector's
// short address with the rules that forward it to them (ADR 0216), from the variable
// PUBLIC_FUNCTIONS_URL. The deploy takes it from the repository variable SUPABASE_FUNCTIONS_URL and
// stops without it; a build without it, as locally and in CI, posts to the local stack. The pages
// and the content security policy in astro.config.mjs both read it here, so they cannot differ.
// Its origin is also the Supabase API the connector's consent page signs in to (src/supabase.ts,
// ADR 0205).

/**
 * The functions' address for the variable as set, or the local stack's.
 * @param {string | undefined} configured
 * @returns {string}
 */
export function functionsUrl(configured) {
  return (configured || 'http://127.0.0.1:54321/functions/v1').replace(/\/$/, '');
}

/**
 * The connector's short address (ADR 0216), which Netlify forwards to the `mcp` function. The
 * Deploy Supabase workflow gives the function the same as MCP_RESOURCE_URL: change both together.
 */
export const MCP_ADDRESS = 'https://mcp.benchbite.com';

/**
 * The `mcp` function's own address, which the short one forwards to.
 * @param {string | undefined} configured
 * @returns {string}
 */
const mcpFunctionUrl = (configured) => `${functionsUrl(configured)}/mcp`;

/**
 * The address an assistant is given for the connector: the short one once the functions are the
 * hosted project's, else the local function's own.
 * @param {string | undefined} configured
 * @returns {string}
 */
export function mcpUrl(configured) {
  return configured ? MCP_ADDRESS : mcpFunctionUrl(configured);
}

/**
 * The Netlify rules that forward the short address to the `mcp` function, the root and every path
 * under it, such as its OAuth metadata; none without the hosted project's functions.
 * @param {string | undefined} configured
 * @returns {string[]}
 */
export function mcpRedirects(configured) {
  if (!configured) return [];
  const target = mcpFunctionUrl(configured);
  return [`${MCP_ADDRESS}/ ${target} 200!`, `${MCP_ADDRESS}/* ${target}/:splat 200!`];
}

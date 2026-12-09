// The address the forms post to, as src/functions-url.mjs reads it.
import { functionsUrl, mcpUrl } from './functions-url.mjs';

export const FUNCTIONS_URL = functionsUrl(import.meta.env.PUBLIC_FUNCTIONS_URL);

/** The address an assistant connects to: the connector's short one (ADR 0216), or locally its own. */
export const MCP_URL = mcpUrl(import.meta.env.PUBLIC_FUNCTIONS_URL);

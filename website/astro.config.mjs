import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { defineConfig } from 'astro/config';
import { loadEnv } from 'vite';

import { functionsUrl, mcpRedirects } from './src/functions-url.mjs';

// Where the forms post to, read as the pages read it: from the environment and the .env files,
// which the config is not given otherwise. `vite` is a dependency only for loadEnv; keep its range
// on the Vite that Astro brings, so that an Astro upgrade moves both.
const env = loadEnv(process.env.NODE_ENV ?? 'production', process.cwd(), 'PUBLIC_');
const functionsOrigin = new URL(functionsUrl(env.PUBLIC_FUNCTIONS_URL)).origin;

/**
 * Puts the rules that forward the connector's short address (ADR 0216) before the site's own in
 * the built `_redirects`: they hold the hosted project's address, which only the build is given.
 */
const forwardMcp = {
  name: 'forward-mcp',
  hooks: {
    'astro:build:done': async ({ dir }) => {
      const rules = mcpRedirects(env.PUBLIC_FUNCTIONS_URL);
      if (rules.length === 0) return;
      const file = fileURLToPath(new URL('_redirects', dir));
      const site = await readFile(file, 'utf8');
      await writeFile(file, `${rules.join('\n')}\n${site}`);
    },
  },
};

export default defineConfig({
  site: 'https://benchbite.com',
  integrations: [forwardMcp],
  devToolbar: { enabled: false },
  // The site has no code blocks, and Shiki's inline styles would not pass the policy below.
  markdown: { syntaxHighlight: false },
  // A Content-Security-Policy in each page, with hashes of what Astro emits inline (#537,
  // ADR 0129). What a <meta> cannot set, as frame-ancestors, is in public/_headers.
  security: {
    csp: {
      directives: [
        "default-src 'self'",
        "base-uri 'none'",
        "object-src 'none'",
        `form-action 'self' ${functionsOrigin}`,
      ],
      styleDirective: {
        resources: ["'self'", { resource: "'unsafe-inline'", kind: 'attribute' }],
      },
    },
  },
  vite: {
    // Files outside this tsconfig's `include`, such as those of packages, would otherwise go by the
    // app's tsconfig one folder up, which needs the app's dependencies to be installed.
    tsconfig: 'tsconfig.json',
  },
});

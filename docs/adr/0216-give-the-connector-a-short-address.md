# 0216. Give the connector a short address

- **Status:** Accepted
- **Date:** 2026-12-09

## Context

The connector's MCP server (ADR 0205) is the Edge Function `mcp`, at the hosted project's
functions address, `https://<project>.supabase.co/functions/v1/mcp`. Users who add it by hand copy
that address from the website's `/connect` page. It is long, names a project instead of Benchbite,
and is what Claude's and ChatGPT's directories would list (#851).

ChatGPT's review also asks for a file at `/.well-known/openai-apps-challenge` on the server's host,
which the project's host cannot serve. A server's address cannot change after a listing there
without a new submission, so the address has to be settled before either directory.

Supabase's custom domain add-on would move the whole project's address, Auth's included, which
Apple's and Google's sign-in and the app point at.

## Decision

- **The connector's address is `https://mcp.benchbite.com`.** The website's host, Netlify, forwards
  it to the function: `mcp.benchbite.com` is a domain alias of the site, and the built `_redirects`
  starts with two rules, one for the root and one for every path under it, each a rewrite (`200!`)
  to the function's address. The build writes them from `PUBLIC_FUNCTIONS_URL`, as the forms' address
  comes, so the project's address is kept in one variable; a build without it, as locally, writes
  none.
- **The function goes by that address.** RFC 9728 asks the protected resource's metadata to name
  the address the client called. `MCP_RESOURCE_URL`, which the deploy gives the function, sets
  `resourceServer` in `withOAuthProtectedResource()`. The `401` then points at
  `https://mcp.benchbite.com/oauth-protected-resource`, which Netlify forwards like any other path.
  Without the variable, as locally, the function goes by the address it was called at.
- **Auth stays where it is.** The authorization server remains the project's Auth, which the
  metadata names; the consent page and the token exchange do not change.
- **`/connect` shows the short address.**

## Alternatives considered

- **Supabase's custom domain add-on:** one domain for the whole project, at a monthly cost. It moves
  Auth too, so the sign-in providers' redirect addresses would change.
- **Keeping the project's address:** nothing to build, but a long address users copy, and no host
  for ChatGPT's verification file.

## Consequences

- An assistant connected at the project's address no longer matches the metadata once the
  function goes by the short one; it is connected again with the short address.
- The connector depends on Netlify too: if the website's host is down, so is the short address.
- Requests take one more hop. Netlify passes their headers and bodies on, and the connector's
  answers are short; one that took longer than Netlify waits for a forwarded answer would fail.
- ChatGPT's verification file, when it is needed, is a file of the website at that path.

# 0205. Connect assistants through an MCP server

- **Status:** Accepted, amended by ADR-0207, ADR-0210, ADR-0216
- **Date:** 2026-12-08

## Context

Some users already talk to their own AI assistant, such as Claude or ChatGPT, every day, and want
to ask it about their training and eating, and log through it (#319). Neither lets another app call
its models on a user's subscription, but both connect to apps through MCP, the Model Context
Protocol: Claude as connectors, ChatGPT as apps. The assistant then runs on the user's subscription,
so a connection costs Benchbite nothing.

MCP's authorization is OAuth 2.1: the server publishes protected resource metadata (RFC 9728),
names an authorization server, and accepts only access tokens issued for it. Supabase Auth can be
that authorization server: it issues tokens with the authorization code flow and PKCE, refreshes
them, publishes its metadata and registers clients. The tokens are the project's ordinary user
tokens with a `client_id` claim, so row level security applies to them as in the app. (ADR 0207
gives them a role of their own, `assistant`, which holds only the rights the connector grants it.)
The feature is in beta. Auth sends the user to a consent page the project hosts, at its site URL
followed by the authorization path.

The site URL is `benchbite://`, kept from before the app confirmed accounts with codes (ADR 0091):
no flow uses it any more, as every email carries a code, and Apple and Google sign in with ID
tokens (ADR 0184, 0185).

## Decision

- **Benchbite connects to assistants through an MCP server**, an Edge Function over Streamable
  HTTP, built with the official MCP SDK. Its tools act with the user's own token.
- **Supabase Auth is its authorization server.** The consent page is on the website, at
  `/oauth/consent`: the user signs in with their account there, and the page says plainly which
  assistant asks and that the data goes to that assistant's provider.
- **The site URL becomes the website.** `supabase/config.toml` holds the local site,
  `http://localhost:4321`, and the deploy workflow replaces it with `https://www.benchbite.com`, as
  it does for the Send Email Hook's address. `additional_redirect_urls` stays as it is.
- **The connector comes with premium**, so only accounts connect; guests and free users cannot.
  The MCP server checks it on every tool call, so an assistant connected before premium ended stays
  connected and is told why it reads nothing.
- **An assistant reads, and logs meals, weight and workout sets.** It deletes nothing and changes no
  plan, workout or target.
- **Benchbite is listed in Claude's and ChatGPT's directories**, beside connecting by its URL.
- **The OAuth server is switched on with the consent page**, and the local stack signs with an
  asymmetric key with the MCP server, which needs one; the hosted project already signs with ES256.
  Each step comes with what it serves (#845, #847).

## Alternatives considered

- **An OAuth layer of our own** in an Edge Function: full control over registration and tokens, but
  an authorization server to write, secure and keep up, and tokens row level security would not
  know without a further step.
- **Bite only:** Bite stays the coach in the app; the connector is for those who live in another
  assistant, and costs nothing per message.
- **The site URL as it was:** Auth would send users to `benchbite://oauth/consent`, which a browser
  on another device cannot open.

## Consequences

- An assistant's provider receives the user's workouts, meals and weight once they connect it; the
  privacy policy has to say so (#850).
- The OAuth server is in beta, so its API may change under the connector.
- A user who signed up with Apple or Google needs those on the website too, to sign in on the
  consent page (#846).
- Auth's emails and links that fall back to the site URL now lead to the website, not into the app;
  none does today.
- Premium is the connector's limit, not the database's: an assistant's token also reaches the Data
  API, which does not check it, and reads there what the connector's tools read (ADR 0208). That is
  only the user's own rows, which the user reads in the app with or without premium, so it is
  accepted rather than checked on every query.

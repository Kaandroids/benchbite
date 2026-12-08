# 0207. An assistant's token has a role of its own

- **Status:** Accepted, amended by ADR-0208
- **Date:** 2026-12-08

## Context

Auth's OAuth server gives an assistant the user allowed, such as Claude or ChatGPT, the user's
ordinary access token, with the assistant's `client_id` added (ADR 0205). Tried on the local stack,
such a token had every right the app has: PostgREST took it for reading and deleting the user's
rows, and every Edge Function for the app took it too, as `withSupabase`'s user mode checks only
that a token is signed. Deleting the account, chatting with Bite on the user's budget and exporting
the data were all open to it. The consent page promises that an assistant reads and logs, and
deletes and changes nothing.

Auth itself already refuses such a token for changing the user (`PUT /auth/v1/user`: "OAuth client
access tokens are not allowed"), and lets it read the user only. Supabase Auth calls a Custom Access
Token Hook, a Postgres function, for every token it issues, the OAuth server's included, at the
first exchange and at each refresh.

## Decision

- **A hook gives every token with a `client_id` the role `assistant`** instead of `authenticated`,
  and leaves its other claims as Auth wrote them. The app's tokens, guests' included, have no
  `client_id` and go out unchanged.
- **`assistant` holds no rights of its own.** It is granted no table, view or function, not even
  `check_app_version()`, which every request of the Data API starts with, so PostgREST refuses it as
  a whole, as Storage does. As new functions are closed to clients (ADR 0126) and nothing is granted
  to it by default, nothing added later reaches it either. The connector grants it what its reads
  and logging need (#847, #848).
- **The app's Edge Functions refuse it**: a shared guard, `appUsersOnly`, lets only tokens with the
  role `authenticated` and no `client_id` into them, before anything runs as the user or the service
  role. A function for the connector is not wrapped in it.
- **The hosted OAuth server is switched on only with this in place**, as Deploy Supabase runs by
  hand.

## Alternatives considered

- **Restrictive policies refusing writes when `auth.jwt() ->> 'client_id'` is set:** the token keeps
  every right the policies forget, on every table to come and in every function that reads the
  user's id; one missed policy is an opening. A role starts from nothing.
- **Scopes:** Supabase's OAuth server knows only `openid`, `email`, `profile` and `phone`, none of
  which limits the Data API.
- **A token of the MCP server's own:** it would need the project's signing key in a function, and
  the assistant would still hold Auth's token, with all its rights.

## Consequences

- An allowed assistant can do nothing until the connector's grants arrive; the MCP server (#847)
  grants the role its reads, including `check_app_version()`.
- A new Edge Function for the app has to use `appUsersOnly`, or it takes an assistant's token.
- An assistant's token can still read the user's profile from Auth (`GET /auth/v1/user`), which Auth
  allows and the consent page's access covers.
- If Supabase stops calling the hook for the OAuth server's tokens, they would come back as
  `authenticated`; the guard in the functions still refuses them by their `client_id`, but the Data
  API would not.

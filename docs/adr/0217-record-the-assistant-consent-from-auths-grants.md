# 0217. Record the assistant consent from Auth's grants

- **Status:** Accepted
- **Date:** 2026-12-10

## Context

Connecting an AI assistant sends health data to its provider with the user's consent (ADR 0205). The other consents are recorded with the version of their text and the time they were given and withdrawn (ADR 0146, ADR 0166), as GDPR Art. 7 (1) asks that a consent can be proven. Art. 9 (2) (a) asks that consent to sharing health data is explicit.

The assistant consent had no such record. Its only trace was Auth's grant in `auth.oauth_consents`: the client and `granted_at`, with `revoked_at` once it ends. The grant says nothing of the text the user agreed to. It is deleted with the client, and Auth may clean up revoked grants. The privacy policy therefore said "the connection itself is the proof" (#897). The maintainer decided on 2026-12-09 that the assistant consent is recorded like the others (#898).

The consent is given on the website's consent page, and withdrawn through the app's Disconnect or elsewhere. Both call Auth directly (`approveAuthorization`, `revokeGrant`). Auth then writes the grant, and no code of ours runs on the way.

## Decision

A trigger on `auth.oauth_consents` records each consent in `assistant_consents` and each end in `assistant_consent_withdrawals`. Each row keeps the user, the client's id and name, and the time. A consent also keeps the version of the consent page's text, from `assistant_consent_version()`.

- **What counts as a consent:** a grant inserted, or given again, when Auth clears `revoked_at` or moves `granted_at`.
- **What counts as an end:** `revoked_at` set, or an active grant deleted, unless its user is being deleted. A client Auth deletes also ends its active grants' consents. Auth only sets the client's `deleted_at` and leaves the grants as they are, so a second trigger on `auth.oauth_clients` records those ends.

Like the other consents, an entry is never changed. Both tables are deleted with the user and listed in the data export. Users read their own; nobody writes them but the trigger.

The version is the day the consent page last changed what it asks for. A change to that text raises it in a migration; a comment on the page's text says so.

Grants given before this migration are recorded with the version `before-2026-12-10`.

## Alternatives considered

- **Record it from the consent page, after `approveAuthorization`:** this could pass the version straight from the page's text. But a record would be missed when the page is closed between the two calls. It would also not see a withdrawal made outside the app.
- **Record withdrawals from the app's Disconnect:** this misses a grant revoked from the assistant's side, or by Auth itself.
- **Keep relying on the grant:** it does not say which text was agreed to, and it does not outlive the client or a cleanup.

## Consequences

- Every way a grant is given or ends is recorded, including ways added to Auth later, as long as Auth keeps writing `auth.oauth_consents`. A change to that table in a Supabase release could stop the trigger or make it fail. Auth's behaviour is covered by pgTAP tests that write the table as Auth does.
- The trigger runs inside Auth's transaction, so an error in it would fail the grant. It does nothing that can fail on Auth's input: a client's long name is cut, not refused.
- `postgres` may create triggers on Auth's tables, but not drop them, as it does not own the tables. A later change goes into the functions the triggers call, which `postgres` owns.
- The text's version lives in the database, apart from the text. Changing what the page says means a migration too.
- The privacy policy's § 14 and § 16 now keep the assistant consent's proof like the others.

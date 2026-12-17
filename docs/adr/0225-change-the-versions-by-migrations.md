# 0225. Change the versions by migrations

- **Status:** Accepted
- **Date:** 2026-12-17

## Context

ADR 0156 keeps the lowest supported version of the app and the current version of each text a
user agrees to on the server, in `supported_app_versions` and `agreement_versions`, and changes
them by hand in the dashboard's SQL editor, without a deploy.

That step lives outside the pull request that calls for it, and it was missed: #897 changed the
terms on the website, but no row named a new version, so no user was asked to accept them. The
rows written in the SQL editor also exist only on the hosted project: the local stack and CI go on
with the old versions, and nothing records who changed what and when.

## Decision

- **Both tables change only by migrations,** like the schema: a new version of a text, or a new
  lowest supported version, is a migration in a pull request.
- **New terms come with their migration** in the pull request that changes their text, with a day
  in the future, so that the text is on the website before the question links to it.
- **A consent's new version, and a new lowest supported version, come in a pull request of their
  own,** once the build they wait for is in the stores (ADR 0159, ADR 0157).
- **The SQL editor is left for an emergency,** followed at once by a migration that makes the same
  change, so that the migrations stay the record.

This amends ADR 0156, whose rows changed in the SQL editor without a deploy.

## Alternatives considered

- **The SQL editor, as before:** takes effect at once, without a deploy; but the step is not part
  of any pull request, so it is missed or not reviewed, and the local stack differs from the
  hosted one.
- **A CI check that fails when a legal text changes without a migration:** catches the missed
  step for sure, but a typo needs no new version, and it adds CI work.

## Consequences

- A new version takes effect only after Deploy Supabase, once the pull request is merged.
- A pull request that changes the terms without a migration shows it in its diff, for the review
  to catch.
- The local stack and CI hold the same versions as the hosted project, so tests and end-to-end
  flows see what users see.

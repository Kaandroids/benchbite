# 0215. Report the Edge Functions' errors to Sentry

- **Status:** Accepted
- **Date:** 2026-12-09

## Context

The app's crashes and errors go to Sentry (ADR 0149), and an email comes for each new kind. The
Edge Functions only write their errors to the platform's logs with `console.error`: Bite failing to
reach the model, the RevenueCat webhook failing to read a customer, a secret missing after a deploy,
Apple refusing to revoke a token. Someone reading the logs sees them; no one is told. The Monitor
workflow (ADR 0067) watches three scheduled jobs, not the functions' errors (#556).

The project moved to Supabase's Pro plan on 2026-12-09. Its log drains, which could send the logs
to an alerting service, are a paid add-on. ADR 0149 had planned a Sentry project of the functions'
own.

## Decision

- **The functions report their errors to Sentry**, to a project of their own, `benchbite-functions`,
  in the same EU organization as the app's. Its DSN is the Edge Function secret `SENTRY_DSN`. Without
  it, as locally and in tests, nothing is sent and nothing fails.
- **What is reported:**
  - every error `logError()` logs;
  - a problem with no error to show for it, such as a secret that is not set, or Apple or a model
    refusing (`reportProblem()`);
  - anything a function's `fetch` throws, through `reported()` around each function's entry, which
    reports it and throws it on to the runtime as before.
- **Nothing of the person.** The SDK runs with no integrations, because a runtime serves many
  requests and the SDK cannot keep them apart, so it takes nothing of the request, the user or their
  breadcrumbs. `beforeSend` drops the user, the request, extra data, the server's name and the
  breadcrumbs, and masks the messages with the app's rule: addresses, tokens, ids and every number
  on its own. That rule now lives in `supabase/functions/_shared/mask.ts`, which the app imports, so
  both mask alike. A report keeps the masked message, the stack trace and a `where` tag naming what
  the code was doing.
- **No tracing, no logs, errors only**, as in the app.
- **A report does not hold up the answer:** Sentry is flushed through `EdgeRuntime.waitUntil`.
- **Sentry alerts on every new issue** by email, as set on the project.
- The privacy policy's § 10, § 12 and § 14 say that the server functions report their errors too.

## Alternatives considered

- **Reading the logs in the dashboard:** nothing to build, but nobody is told when something breaks.
- **Supabase's log drains to an alerting service:** catch the platform's own errors too, such as
  timeouts, but cost an add-on and send whole log lines, which would need their own scrubbing.
- **An error count of our own in a table, checked by the Monitor:** no new recipient, but more code,
  a count without the stack trace, and an alert at most once a day.

## Consequences

- An error a function only returns, without logging or throwing it, is not reported. The functions
  log what fails, so this covers what they knew of.
- The platform's own failures, such as a function killed at its memory or time limit, are not
  reported, as no code of ours runs then.
- A report's masked text can still name a table, a column or a constraint, which tells where the
  code failed and is not the person's data.
- `@sentry/deno` is pinned in `deno.json`, and Dependabot updates it with the functions' other
  dependencies.

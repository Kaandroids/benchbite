# Legal texts

The terms of use and the privacy policy, in each language of the website. German prevails; the
other languages are translations of it.

## Changing a text

A changed text on the website does not ask anyone to accept it. The app asks a user again only
when the server names a new version (ADR 0156, ADR 0158), so a change takes, in the same pull
request:

1. **The new date** in `AS_OF` in `index.ts`, shown above the text.
2. **A migration adding the new version** to `public.agreement_versions`, when users must accept
   or consent again: the terms, or the health data or AI consent when what they consent to
   changes. A row holds the version (the date), the day it applies and a summary of what changed
   in each language of the app:

   ```sql
   insert into public.agreement_versions (agreement, version, applies_at, summary)
   values (
     'terms', '2026-12-09', '2027-01-09',
     '{"en": "…", "de": "…", "tr": "…"}'
   );
   ```

   A day in the future announces the terms ahead and lets users put the question off until then.
   Publish the text before the day: the app's question links to it.

3. **The version in `src/requirements/built-with.ts`**, which a build uses until the server
   answers.

A fix that changes no rights or duties, such as a typo, needs no new version.

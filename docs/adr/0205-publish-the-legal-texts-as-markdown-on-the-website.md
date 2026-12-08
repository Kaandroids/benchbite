# 0205. Publish the legal texts as Markdown on the website

- **Status:** Accepted
- **Date:** 2026-12-08

## Context

The website's terms, privacy policy and imprint held placeholders (#48, #44, #679). The texts are
now written in German and checked by a lawyer; the terms say that the German version prevails
(§ 13 (2)). The app links to `/terms` and `/privacy`, and the site has English at its root,
German under `/de` and Turkish under `/tr`. Each text has about 20 sections, two tables and
cross-references, far more than the short strings in `src/i18n`.

## Decision

- **Each text is a Markdown file per language,** `website/src/legal/<locale>/<text>.md`, rendered
  by Astro into the legal page. The page's list of sections comes from the file's `##` headings.
- **The German file is the text the lawyer approved, word for word;** the English and Turkish
  files are translations of it. Their pages say so and link to the German one.
- **The date a text is as of lives in `website/src/legal/index.ts`,** one per text, and shows
  above it. A changed text gets a new date there.
- **The imprint keeps its card,** with the provider's name and address written in the page, the
  same in every language. The phone number and the VAT ID follow when they exist (#844).

## Alternatives considered

- **Strings in `src/i18n`, one per paragraph:** the way the rest of the site is written, but a
  text of this length becomes hundreds of keys, and a change by the lawyer would have to be found
  and split across them.
- **Astro content collections:** they add a schema and a config for two texts that need neither.
- **Linking to the Claude Doc or a PDF:** no work on the site, but the texts would live outside
  the repository, without history, and a PDF reads badly on a phone.

## Consequences

- A change to a text is a change to its three files, reviewed in a pull request; the German one
  decides, and the translations follow it in the same pull request.
- The section anchors come from the headings, so renaming a heading changes its link. Nothing
  links to a section today.
- New terms that users must accept still need the server's row for the new version (ADR 0158);
  the date on the page does not ask anyone again.

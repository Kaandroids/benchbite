import type { MarkdownInstance } from 'astro';

import type { Locale } from '../i18n';

export type LegalText = 'terms' | 'privacy';

/**
 * The date each text is as of, shown above it. A new date goes with a changed text; terms that
 * users must accept again also need the server's row for the new version (ADR 0158).
 */
export const AS_OF: Record<LegalText, string> = {
  terms: '2026-12-07',
  privacy: '2026-12-07',
};

/** The language whose version prevails (terms § 13 (2)); the others are translations of it. */
export const BINDING_LOCALE: Locale = 'de';

const TEXTS = import.meta.glob<MarkdownInstance<Record<string, never>>>('./*/*.md', {
  eager: true,
});

/** A text in a language, as written in `src/legal/<locale>/<text>.md`. */
export function legalText(locale: Locale, text: LegalText) {
  const module = TEXTS[`./${locale}/${text}.md`];
  if (!module) throw new Error(`No ${text} in ${locale}`);
  return module;
}

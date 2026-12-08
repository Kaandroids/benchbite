import { de } from './de';
import { en, type Messages } from './en';
import { tr } from './tr';

/**
 * A new language also needs its rule in `public/_redirects`, its place in the Edge Functions'
 * `SITE_LOCALES` (supabase/functions/_shared/site.ts) and their email copy, and in the app's
 * `WEBSITE_LANGUAGES` (src/lib/links.ts).
 */
export const LOCALES = ['en', 'de', 'tr'] as const;
export type Locale = (typeof LOCALES)[number];

/**
 * The pages below the landing page, as they appear in addresses. The Edge Functions redirect to
 * the `delete-account/*`, `withdraw-consent/*` and `export-data/*` ones (the functions
 * *-account-deletion, *-consent-withdrawal and *-data-export): a new name goes there too.
 */
export type Page =
  | 'privacy'
  | 'terms'
  | 'imprint'
  | 'support'
  | 'support/sent'
  | 'support/failed'
  | 'delete-account'
  | 'delete-account/sent'
  | 'delete-account/done'
  | 'delete-account/expired'
  | 'withdraw-consent'
  | 'withdraw-consent/sent'
  | 'withdraw-consent/done'
  | 'withdraw-consent/expired'
  | 'export-data'
  | 'export-data/sent'
  | 'export-data/expired'
  | 'oauth/consent'
  | 'connect';

/** What the sent and expired pages of a link say, as every kind of link has them. */
type LinkCopy = Messages['deleteLink'] & Messages['withdrawLink'] & Messages['exportLink'];
export type LinkSentCopy = Pick<
  LinkCopy,
  'sentTitle' | 'sentText' | 'sentHow' | 'sentNote' | 'anotherEmail'
>;
/** The done page's, which only deleting an account and withdrawing a consent have. */
export type LinkDoneCopy = Pick<
  Messages['deleteLink'] & Messages['withdrawLink'],
  'doneTitle' | 'doneText' | 'doneNote' | 'backToStart'
>;
export type LinkExpiredCopy = Pick<LinkCopy, 'expiredTitle' | 'expiredText' | 'askAgain'>;

/** English lives at the root, so the links in the app (`/privacy`) stay short. */
const DEFAULT_LOCALE: Locale = 'en';

const MESSAGES: Record<Locale, Messages> = { en, de, tr };

export const messagesFor = (locale: Locale) => MESSAGES[locale];

/** A page's address in a language; without a page, the landing page's. */
export const localePath = (locale: Locale, page: Page | '' = '') => {
  const prefix = locale === DEFAULT_LOCALE ? '' : `/${locale}`;
  return `${prefix}/${page}`;
};

/** The paths of a page under `[...locale]`, one per language. */
export const localeStaticPaths = () =>
  LOCALES.map((locale) => ({
    params: { locale: locale === DEFAULT_LOCALE ? undefined : locale },
    props: { locale },
  }));

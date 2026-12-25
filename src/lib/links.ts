/** The privacy policy, which the consent in the onboarding and the plans refer to. */
export const PRIVACY_POLICY_URL = 'https://benchbite.com/privacy';

/** The terms of use, which the onboarding asks the user to accept. */
export const TERMS_URL = 'https://benchbite.com/terms';

/** The imprint (§ 5 DDG), which has to be easy to reach from the app too (#679). */
export const IMPRINT_URL = 'https://benchbite.com/imprint';

/** How to connect Benchbite to Claude or ChatGPT, which the settings link to without one (#849). */
export const CONNECT_ASSISTANT_URL = 'https://benchbite.com/connect';

/** Where a friend's link opens, the code at its end (#821, #974). */
export const FRIEND_LINK_URL = 'https://www.benchbite.com/add/';

/** The website's languages besides English, as its `LOCALES` (website/src/i18n/index.ts). */
const WEBSITE_LANGUAGES: readonly string[] = ['de', 'tr'];

/**
 * A page of the website in the given language. English is at the root and the other languages
 * under their code (`/de/imprint`), as the website lays them out; a language it lacks gets English.
 */
export function inLanguage(url: string, language: string) {
  if (!WEBSITE_LANGUAGES.includes(language)) return url;
  const page = new URL(url);
  page.pathname = `/${language}${page.pathname}`;
  return page.toString();
}

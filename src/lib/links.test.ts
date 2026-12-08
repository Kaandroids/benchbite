import { IMPRINT_URL, inLanguage, PRIVACY_POLICY_URL } from './links';

it('puts the website’s other languages under their code', () => {
  expect(inLanguage(IMPRINT_URL, 'de')).toBe('https://benchbite.com/de/imprint');
  expect(inLanguage(PRIVACY_POLICY_URL, 'tr')).toBe('https://benchbite.com/tr/privacy');
});

it('keeps English, and a language the website lacks, at the root', () => {
  expect(inLanguage(IMPRINT_URL, 'en')).toBe(IMPRINT_URL);
  expect(inLanguage(IMPRINT_URL, 'fr')).toBe(IMPRINT_URL);
});

import { Linking } from 'react-native';

import i18n from '@/i18n';

import { TERMS_URL } from './links';
import { openWebsite } from './open-website';

beforeEach(() => {
  jest.spyOn(Linking, 'openURL').mockReset().mockResolvedValue(undefined);
});

afterEach(async () => {
  await i18n.changeLanguage('en');
});

it('opens the page in the app’s language', async () => {
  await i18n.changeLanguage('de');
  openWebsite(TERMS_URL);
  expect(Linking.openURL).toHaveBeenCalledWith('https://benchbite.com/de/terms');
});

it('opens English at the root', () => {
  openWebsite(TERMS_URL);
  expect(Linking.openURL).toHaveBeenCalledWith(TERMS_URL);
});

import { router } from 'expo-router';
import { Linking } from 'react-native';

import i18n from '@/i18n';
import { fireEvent, render, screen } from '@/test/render';

import { LegalSection } from './legal-section';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Linking, 'openURL').mockResolvedValue();
});

afterEach(async () => {
  await i18n.changeLanguage('en');
});

it('opens the terms and the imprint on the website', async () => {
  await render(<LegalSection />);
  await fireEvent.press(screen.getByRole('link', { name: 'Terms of use' }));
  expect(Linking.openURL).toHaveBeenCalledWith('https://benchbite.com/terms');
  await fireEvent.press(screen.getByRole('link', { name: 'Imprint' }));
  expect(Linking.openURL).toHaveBeenCalledWith('https://benchbite.com/imprint');
});

it('opens them in the app’s language', async () => {
  await i18n.changeLanguage('de');
  await render(<LegalSection />);
  await fireEvent.press(screen.getByRole('link', { name: 'Impressum' }));
  expect(Linking.openURL).toHaveBeenCalledWith('https://benchbite.com/de/imprint');
});

it('leads to the licences and credits', async () => {
  await render(<LegalSection />);
  const row = screen.getByRole('button', { name: 'Licences and credits' });
  expect(row).toHaveProp('accessibilityHint', 'Opens the licences and credits');
  await fireEvent.press(row);
  expect(router.push).toHaveBeenCalledWith('/licences');
});

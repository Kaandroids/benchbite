import { router } from 'expo-router';
import { Linking } from 'react-native';

import { fireEvent, render, screen } from '@/test/render';

import { SourcesLink } from './sources-link';
import { SOURCES, SourcesScreen } from './sources-screen';

jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() } }));

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Linking, 'openURL').mockReset().mockResolvedValue(undefined);
});

it('says what each figure is and where it comes from', async () => {
  await render(<SourcesScreen />);
  expect(screen.getByText('Calories at rest')).toBeOnTheScreen();
  expect(
    screen.getByText('Mifflin et al., 1990. American Journal of Clinical Nutrition'),
  ).toBeOnTheScreen();
  expect(screen.getByText('Heart rate zones')).toBeOnTheScreen();
  expect(screen.getByText('Not medical advice')).toBeOnTheScreen();
});

it('states the activity factors and pace limits from the app’s own constants', async () => {
  await render(<SourcesScreen />);
  expect(screen.getByText(/an activity multiplier of 1\.2 to 1\.725,/)).toBeOnTheScreen();
  expect(
    screen.getByText(/loses at most 1 % of your weight a week, or gains at most 0\.5 %/),
  ).toBeOnTheScreen();
});

it('opens each source in the browser', async () => {
  await render(<SourcesScreen />);
  for (const link of screen.getAllByRole('link')) {
    await fireEvent.press(link);
  }
  expect(jest.mocked(Linking.openURL).mock.calls.map(([url]) => url)).toEqual(
    SOURCES.flatMap((source) => source.links.map((link) => link.url)),
  );
});

it('opens the sources from a link under the figures', async () => {
  await render(<SourcesLink />);
  await fireEvent.press(screen.getByText('How we work these out'));
  expect(router.push).toHaveBeenCalledWith('/sources');
});

it('keeps the onboarding within its own routes', async () => {
  await render(<SourcesLink href="/onboarding/sources" />);
  await fireEvent.press(screen.getByText('How we work these out'));
  expect(router.push).toHaveBeenCalledWith('/onboarding/sources');
});

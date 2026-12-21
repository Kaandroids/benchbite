import { MIN_HEALTHY_BMI } from '@shared/body/limits';
import { router } from 'expo-router';
import { Linking } from 'react-native';

import { fireEvent, render, screen } from '@/test/render';

import { SourcesLink } from './sources-link';
import { DEFAULT_WATER_GOAL_ML } from '@/profile/water-goal';

import { EstimatesNote } from './estimates-note';
import { SOURCES, SourcesScreen, WATER_GUIDE_ML } from './sources-screen';

jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() } }));
// The water goal's constants come with its queries, which load the client.
jest.mock('@/lib/supabase', () => ({ supabase: {} }));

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

it('states the healthy BMI and the water guide from the app’s own constants', async () => {
  await render(<SourcesScreen />);
  expect(MIN_HEALTHY_BMI).toBe(18.5);
  expect(
    screen.getByText('A target weight under a BMI of 18.5 counts as underweight.'),
  ).toBeOnTheScreen();
  expect(screen.getByText(/about 2 to 2\.5 litres a day from drinks and food/)).toBeOnTheScreen();
  expect(
    screen.getByText('WHO, 2000. Obesity: preventing and managing the global epidemic'),
  ).toBeOnTheScreen();
  expect(screen.getByText('Hall, 2008. International Journal of Obesity')).toBeOnTheScreen();
});

it('keeps the water goal one starts with within the guide it cites', () => {
  expect(DEFAULT_WATER_GOAL_ML).toBeGreaterThanOrEqual(WATER_GUIDE_ML[0]);
  expect(DEFAULT_WATER_GOAL_ML).toBeLessThanOrEqual(WATER_GUIDE_ML[1]);
});

it('says the estimates are not medical advice', async () => {
  await render(<EstimatesNote />);
  expect(screen.getByText('These are estimates, not medical advice.')).toBeOnTheScreen();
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

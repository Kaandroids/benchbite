import { act, fireEvent, render, screen, waitFor } from '@/test/render';

import {
  isHealthConnected,
  readSync,
  setHealthConnected,
  setReadSync,
  setWriteSince,
  writeSince,
} from './connection';
import {
  healthAvailability,
  healthStepsAllowed,
  healthStillAllowed,
  healthWeightAllowed,
  installHealthStore,
  releaseHealthAccess,
  requestHealthAccess,
  requestHealthWriteAccess,
  type HealthAvailability,
} from './health';
import { giveHealthAppConsent, withdrawHealthAppConsent } from './health-app-consent';
import { HealthSection } from './health-section';

jest.mock('expo-sqlite/kv-store', () => {
  const items = new Map<string, string>();
  return {
    Storage: {
      getItemSync: (key: string) => items.get(key) ?? null,
      setItemSync: (key: string, value: string) => void items.set(key, value),
      removeItemSync: (key: string) => void items.delete(key),
    },
  };
});
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('./health-app-consent', () => ({
  giveHealthAppConsent: jest.fn(() => Promise.resolve()),
  withdrawHealthAppConsent: jest.fn(() => Promise.resolve()),
}));
jest.mock('./health', () => ({
  healthStore: 'appleHealth',
  healthAvailability: jest.fn(),
  healthMeasurementsAllowed: jest.fn(() => Promise.resolve(true)),
  healthStepsAllowed: jest.fn(),
  healthStillAllowed: jest.fn(),
  healthWeightAllowed: jest.fn(),
  healthWorkoutsAllowed: jest.fn(() => Promise.resolve(true)),
  requestHealthAccess: jest.fn(),
  requestHealthWriteAccess: jest.fn(),
  releaseHealthAccess: jest.fn(),
  installHealthStore: jest.fn(),
}));

const available = (availability: HealthAvailability) =>
  jest.mocked(healthAvailability).mockResolvedValue(availability);

beforeEach(() => {
  jest.clearAllMocks();
  setHealthConnected(false);
  setReadSync('weight', null);
  available('available');
  jest.mocked(requestHealthAccess).mockResolvedValue(true);
  jest.mocked(healthStillAllowed).mockResolvedValue(true);
  jest.mocked(healthWeightAllowed).mockResolvedValue(true);
  jest.mocked(healthStepsAllowed).mockResolvedValue(true);
  jest.mocked(releaseHealthAccess).mockResolvedValue();
});

const row = () => screen.getByRole('button', { name: /Apple Health/ });

it('says what connecting adds, and asks before the system does', async () => {
  await render(<HealthSection />);
  expect(screen.getByText('Not connected')).toBeOnTheScreen();
  expect(
    screen.getByText('Adds the heart rate and calories your watch measured to your workouts.'),
  ).toBeOnTheScreen();

  await fireEvent.press(row());

  expect(await screen.findByText('Read from Apple Health?')).toBeOnTheScreen();
  expect(screen.getByText('Heart rate')).toBeOnTheScreen();
  expect(screen.getByText('Active calories')).toBeOnTheScreen();
  expect(screen.getByText('Weight')).toBeOnTheScreen();
  expect(screen.getByText('Body fat and waist')).toBeOnTheScreen();
  expect(screen.getByText('Used for')).toBeOnTheScreen();
  expect(
    screen.getByText(
      'By continuing, you allow Benchbite to process this health data for these purposes.',
    ),
  ).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Read the privacy policy' })).toBeOnTheScreen();
  expect(requestHealthAccess).not.toHaveBeenCalled();
  expect(giveHealthAppConsent).not.toHaveBeenCalled();
});

it('connects once the system allowed it', async () => {
  await render(<HealthSection />);
  await fireEvent.press(row());
  await fireEvent.press(await screen.findByRole('button', { name: 'Continue' }));

  expect(giveHealthAppConsent).toHaveBeenCalledWith('appleHealth');
  expect(requestHealthAccess).toHaveBeenCalled();
  expect(await screen.findByText('Connected')).toBeOnTheScreen();
  expect(isHealthConnected()).toBe(true);
  expect(readSync('weight')).toBe('on');
  expect(readSync('measurements')).toBe('on');
  expect(readSync('steps')).toBe('on');
});

it('leaves weight to be asked for alone when the system allowed the rest without it', async () => {
  jest.mocked(healthWeightAllowed).mockResolvedValue(false);
  await render(<HealthSection />);
  await fireEvent.press(row());
  await fireEvent.press(await screen.findByRole('button', { name: 'Continue' }));

  expect(await screen.findByText('Connected')).toBeOnTheScreen();
  expect(readSync('weight')).toBeNull();
});

it('offers no Not now, and connects nothing when the sheet is closed', async () => {
  await render(<HealthSection />);
  await fireEvent.press(row());
  expect(await screen.findByRole('button', { name: 'Continue' })).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Not now' })).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Close' }));

  expect(requestHealthAccess).not.toHaveBeenCalled();
  expect(giveHealthAppConsent).not.toHaveBeenCalled();
  expect(screen.queryByText('Read from Apple Health?')).toBeNull();
  expect(isHealthConnected()).toBe(false);
});

it('says where to allow it when the system refused', async () => {
  jest.mocked(requestHealthAccess).mockResolvedValue(false);
  await render(<HealthSection />);
  await fireEvent.press(row());
  await fireEvent.press(await screen.findByRole('button', { name: 'Continue' }));

  expect(
    await screen.findByText(
      'Benchbite may not read your heart rate yet. Allow it in the Health app, under Sharing.',
    ),
  ).toBeOnTheScreen();
  expect(isHealthConnected()).toBe(false);
  expect(withdrawHealthAppConsent).toHaveBeenCalledTimes(1);
});

it('asks the system nothing when the consent could not be recorded', async () => {
  jest.mocked(giveHealthAppConsent).mockRejectedValueOnce(new Error('offline'));
  await render(<HealthSection />);
  await fireEvent.press(row());
  await fireEvent.press(await screen.findByRole('button', { name: 'Continue' }));

  expect(await screen.findByText('That didn’t work. Try again in a moment.')).toBeOnTheScreen();
  expect(requestHealthAccess).not.toHaveBeenCalled();
  expect(isHealthConnected()).toBe(false);
  expect(withdrawHealthAppConsent).not.toHaveBeenCalled();
});

it('says so when asking fails, and stays unconnected', async () => {
  jest.mocked(requestHealthAccess).mockRejectedValue(new Error('no entitlement'));
  await render(<HealthSection />);
  await fireEvent.press(row());
  await fireEvent.press(await screen.findByRole('button', { name: 'Continue' }));

  expect(await screen.findByText('That didn’t work. Try again in a moment.')).toBeOnTheScreen();
  expect(isHealthConnected()).toBe(false);
  expect(withdrawHealthAppConsent).toHaveBeenCalledTimes(1);
});

it('points to Google Play when Health Connect is missing or old', async () => {
  available('missing');
  await render(<HealthSection />);
  await fireEvent.press(row());

  expect(await screen.findByText('Health Connect is needed')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: 'Open Google Play' }));

  expect(installHealthStore).toHaveBeenCalled();
});

it('says so on a device without health data', async () => {
  available('unavailable');
  await render(<HealthSection />);
  await fireEvent.press(row());

  expect(await screen.findByText('This device has no health data to read.')).toBeOnTheScreen();
});

it('disconnects only when asked twice, and gives up what was allowed', async () => {
  setHealthConnected(true);
  await render(<HealthSection />);
  await fireEvent.press(row());

  await fireEvent.press(await screen.findByRole('button', { name: 'Keep connected' }));
  expect(isHealthConnected()).toBe(true);

  await fireEvent.press(row());
  await fireEvent.press(await screen.findByRole('button', { name: 'Disconnect' }));

  await waitFor(() => expect(isHealthConnected()).toBe(false));
  expect(releaseHealthAccess).toHaveBeenCalledTimes(1);
  expect(withdrawHealthAppConsent).toHaveBeenCalledTimes(1);
  expect(await screen.findByText('Not connected')).toBeOnTheScreen();
});

it('says where to take access back when giving it up failed', async () => {
  setHealthConnected(true);
  jest.mocked(releaseHealthAccess).mockRejectedValue(new Error('busy'));
  await render(<HealthSection />);
  await fireEvent.press(row());
  await fireEvent.press(await screen.findByRole('button', { name: 'Disconnect' }));

  expect(
    await screen.findByText(
      'Benchbite stopped reading, but Health Connect still allows it. Take it back in Health Connect.',
    ),
  ).toBeOnTheScreen();
  expect(isHealthConnected()).toBe(false);
});

it('lets go of a connection the system has taken back', async () => {
  setHealthConnected(true);
  jest.mocked(healthStillAllowed).mockResolvedValue(false);
  await render(<HealthSection />);

  expect(await screen.findByText('Not connected')).toBeOnTheScreen();
  await act(async () => {});
  expect(isHealthConnected()).toBe(false);
});

describe('saving workouts', () => {
  const toggle = () => screen.getByRole('switch', { name: 'Save workouts to Apple Health' });

  beforeEach(() => {
    setHealthConnected(true);
    jest.mocked(requestHealthWriteAccess).mockResolvedValue(true);
  });

  it('is offered only once the store is connected', async () => {
    setHealthConnected(false);
    await render(<HealthSection />);
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('says what is written before the system asks, and saves from then on once allowed', async () => {
    await render(<HealthSection />);
    expect(toggle()).toHaveProp('value', false);

    await fireEvent(toggle(), 'valueChange', true);
    expect(await screen.findByText('Save your workouts to Apple Health?')).toBeOnTheScreen();
    expect(
      screen.getByText('Strength training, with its start, end and active calories'),
    ).toBeOnTheScreen();
    expect(requestHealthWriteAccess).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
    expect(requestHealthWriteAccess).toHaveBeenCalled();
    await waitFor(() => expect(toggle()).toHaveProp('value', true));
    expect(writeSince()).not.toBeNull();
  });

  it('says where to allow it when the system did not', async () => {
    jest.mocked(requestHealthWriteAccess).mockResolvedValue(false);
    await render(<HealthSection />);
    await fireEvent(toggle(), 'valueChange', true);
    await fireEvent.press(await screen.findByRole('button', { name: 'Continue' }));

    expect(
      await screen.findByText(
        'Benchbite may not save workouts yet. Allow it in the Health app, under Sharing.',
      ),
    ).toBeOnTheScreen();
    expect(writeSince()).toBeNull();
  });

  it('stops at once when turned off', async () => {
    setWriteSince(new Date());
    await render(<HealthSection />);
    await fireEvent(toggle(), 'valueChange', false);
    expect(writeSince()).toBeNull();
    expect(screen.queryByText('Save your workouts to Apple Health?')).toBeNull();
  });
});

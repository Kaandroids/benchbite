import { router } from 'expo-router';

import { useHeightUnit } from '@/profile/units';
import { act, fireEvent, render, screen } from '@/test/render';

import { MeasurementsSection, MeasurementsToggle } from './measurements-section';
import {
  setMeasurementsOpen,
  setShownKinds,
  useBodyFat,
  useLogMeasurements,
  useMeasurements,
  type Measurement,
} from './measurements';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/profile/units', () => ({ useHeightUnit: jest.fn() }));
jest.mock('./measurements', () => ({
  ...jest.requireActual('./measurements'),
  useMeasurements: jest.fn(),
  useBodyFat: jest.fn(),
  useLogMeasurements: jest.fn(),
}));

const mutateAsync = jest.fn();

function mockMeasurements(data: Measurement[] | undefined, heightUnit: 'cm' | 'ft' = 'cm') {
  jest.mocked(useMeasurements).mockReturnValue({
    data,
    isError: false,
    refetch: jest.fn(),
  } as never);
  // As body_fat_days() estimates it from MEASURED.
  const days = data?.length
    ? [
        { measuredOn: '2026-09-14', value: 16.9, estimated: true },
        { measuredOn: '2026-12-13', value: 14.1, estimated: true },
      ]
    : [];
  jest.mocked(useBodyFat).mockReturnValue({ data: { days, estimates: true } } as never);
  jest.mocked(useHeightUnit).mockReturnValue({ data: heightUnit } as never);
}

const MEASURED: Measurement[] = [
  { kind: 'waist', measuredOn: '2026-09-14', value: 86, fromHealth: false, source: null },
  { kind: 'neck', measuredOn: '2026-09-14', value: 38, fromHealth: false, source: null },
  { kind: 'waist', measuredOn: '2026-12-13', value: 82.5, fromHealth: false, source: null },
];

beforeEach(() => {
  jest.clearAllMocks();
  mutateAsync.mockResolvedValue(undefined);
  jest.mocked(useLogMeasurements).mockReturnValue({
    mutateAsync,
    isPending: false,
    isError: false,
  } as never);
  setShownKinds(['waist', 'hips', 'chest', 'neck', 'upper_arm', 'thigh', 'body_fat']);
});

describe('MeasurementsToggle', () => {
  it('opens and closes the measurements', async () => {
    setMeasurementsOpen(false);
    await render(<MeasurementsToggle />);
    const name = 'Measurements';
    await act(() => fireEvent.press(screen.getByRole('button', { name, expanded: false })));
    await act(() => fireEvent.press(screen.getByRole('button', { name, expanded: true })));
    expect(screen.getByRole('button', { name, expanded: false })).toBeOnTheScreen();
  });
});

describe('MeasurementsSection', () => {
  it('asks for the first measurements', async () => {
    mockMeasurements([]);
    await render(<MeasurementsSection />);
    expect(screen.getByText(/show what the scale doesn’t/)).toBeOnTheScreen();
    await act(() => fireEvent.press(screen.getByText('Log measurements')));
    expect(screen.getByRole('header', { name: 'Log measurements' })).toBeOnTheScreen();
  });

  it('lists each kind with its latest value and change, body fat estimated', async () => {
    mockMeasurements(MEASURED);
    await render(<MeasurementsSection />);
    expect(screen.getByText('Last logged December 13')).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: 'Waist, 82.5 cm, down 3.5 since the first' }),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Hips, Not logged yet' })).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: 'Body fat, 14.1 %, estimated, down 2.8 since the first' }),
    ).toBeOnTheScreen();
    // The estimate is cited.
    expect(screen.getByText('These are estimates, not medical advice.')).toBeOnTheScreen();
    expect(screen.getByText('How we work these out')).toBeOnTheScreen();
  });

  it('says when body fat could not be loaded, and loads both again', async () => {
    mockMeasurements(MEASURED);
    const refetch = jest.fn();
    jest.mocked(useBodyFat).mockReturnValue({ data: undefined, isError: true, refetch } as never);
    await render(<MeasurementsSection />);
    expect(screen.getByText("We couldn't load your measurements.")).toBeOnTheScreen();
    await act(() => fireEvent.press(screen.getByText('Try again')));
    expect(refetch).toHaveBeenCalled();
    expect(jest.mocked(useMeasurements).mock.results[0]?.value.refetch).toHaveBeenCalled();
  });

  it('shows lengths in inches for heights in feet', async () => {
    mockMeasurements(MEASURED, 'ft');
    await render(<MeasurementsSection />);
    expect(
      screen.getByRole('button', { name: 'Waist, 32.5 in, down 1.4 since the first' }),
    ).toBeOnTheScreen();
  });

  it('opens a kind’s history', async () => {
    mockMeasurements(MEASURED);
    await render(<MeasurementsSection />);
    await act(() => fireEvent.press(screen.getByRole('button', { name: /^Waist/ })));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/progress/measurement',
      params: { kind: 'waist' },
    });
  });

  it('calls body fat an estimate only when it is the app’s own', async () => {
    mockMeasurements([
      ...MEASURED,
      { kind: 'body_fat', measuredOn: '2026-12-15', value: 15, fromHealth: false, source: null },
    ]);
    jest.mocked(useBodyFat).mockReturnValue({
      data: {
        days: [
          { measuredOn: '2026-09-14', value: 16.9, estimated: true },
          { measuredOn: '2026-12-15', value: 15, estimated: false },
        ],
        estimates: true,
      },
    } as never);
    await render(<MeasurementsSection />);
    expect(screen.queryByText('These are estimates, not medical advice.')).toBeNull();
    expect(screen.getByText('How we work these out')).toBeOnTheScreen();
  });

  it('shows only the kinds chosen', async () => {
    mockMeasurements(MEASURED);
    setShownKinds(['waist']);
    await render(<MeasurementsSection />);
    expect(screen.queryByRole('button', { name: /^Hips/ })).toBeNull();
    expect(screen.queryByText('How we work these out')).toBeNull();
    expect(screen.queryByText('These are estimates, not medical advice.')).toBeNull();
  });
});

describe('logging', () => {
  async function openLog(heightUnit: 'cm' | 'ft' = 'cm') {
    mockMeasurements(MEASURED, heightUnit);
    await render(<MeasurementsSection />);
    await act(() => fireEvent.press(screen.getByRole('button', { name: 'Log measurements' })));
  }

  it('logs what was typed for today, in centimetres', async () => {
    await openLog('ft');
    await act(() => fireEvent.changeText(screen.getByLabelText('Waist in in'), '32,5'));
    await act(() => fireEvent.changeText(screen.getByLabelText('Body fat in %'), '17'));
    await act(() => fireEvent.press(screen.getByText('Save')));
    expect(mutateAsync).toHaveBeenCalledWith({
      day: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      values: { waist: 82.6, body_fat: 17 },
    });
  });

  it('refuses a value out of range', async () => {
    await openLog();
    await act(() => fireEvent.changeText(screen.getByLabelText('Chest in cm'), '400'));
    await act(() => fireEvent.press(screen.getByText('Save')));
    expect(
      screen.getByText('That doesn’t look right. Check the value and its unit.'),
    ).toBeOnTheScreen();
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it('shows the last value of each kind', async () => {
    await openLog();
    expect(screen.getByText('Last: 82.5 cm, December 13')).toBeOnTheScreen();
    expect(screen.getByText('Estimate now: 14.1 %')).toBeOnTheScreen();
  });
});

describe('MeasurementsSection with the health store', () => {
  it('marks a value the store gave with a heart, and says what it means', async () => {
    mockMeasurements([
      ...MEASURED,
      { kind: 'waist', measuredOn: '2026-12-15', value: 82, fromHealth: true, source: 'Withings' },
    ]);
    await render(<MeasurementsSection />);
    expect(
      screen.getByRole('button', {
        name: 'Waist, 82 cm, From your health app, down 4 since the first',
      }),
    ).toBeOnTheScreen();
    expect(screen.getByText('From your health app')).toBeOnTheScreen();
  });

  it('says nothing of the store when no value came from it', async () => {
    mockMeasurements(MEASURED);
    await render(<MeasurementsSection />);
    expect(screen.queryByText('From your health app')).toBeNull();
  });
});

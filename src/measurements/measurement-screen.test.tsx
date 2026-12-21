import { useHeightUnit } from '@/profile/units';
import { act, fireEvent, render, screen } from '@/test/render';

import { MeasurementScreen } from './measurement-screen';
import {
  useBodyFat,
  useCorrectMeasurement,
  useDeleteMeasurement,
  useMeasurements,
  type Measurement,
} from './measurements';

jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() } }));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/profile/units', () => ({ useHeightUnit: jest.fn() }));
jest.mock('./measurements', () => ({
  ...jest.requireActual('./measurements'),
  useMeasurements: jest.fn(),
  useBodyFat: jest.fn(),
  useCorrectMeasurement: jest.fn(),
  useDeleteMeasurement: jest.fn(),
}));

const correct = jest.fn();
const remove = jest.fn();

type Day = { measuredOn: string; value: number; estimated: boolean };

function mock(data: Measurement[], days: Day[] = [], estimates = true) {
  const loaded = { data, isSuccess: true, isError: false, isPending: false, refetch: jest.fn() };
  jest.mocked(useMeasurements).mockReturnValue(loaded as never);
  jest.mocked(useBodyFat).mockReturnValue({ ...loaded, data: { days, estimates } } as never);
  jest.mocked(useHeightUnit).mockReturnValue({ data: 'cm' } as never);
}

const today = new Date();
const iso = (daysBack: number) => {
  const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysBack);
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(
    day.getDate(),
  ).padStart(2, '0')}`;
};

beforeEach(() => {
  jest.clearAllMocks();
  correct.mockResolvedValue(undefined);
  remove.mockResolvedValue(undefined);
  jest.mocked(useCorrectMeasurement).mockReturnValue({
    mutateAsync: correct,
    isPending: false,
    isError: false,
  } as never);
  jest.mocked(useDeleteMeasurement).mockReturnValue({
    mutateAsync: remove,
    isPending: false,
    isError: false,
  } as never);
});

it('shows the latest value, its change and every entry', async () => {
  mock([
    { kind: 'waist', measuredOn: iso(30), value: 86, fromHealth: false, source: null },
    { kind: 'waist', measuredOn: iso(2), value: 82.5, fromHealth: false, source: null },
  ]);
  await render(<MeasurementScreen kind="waist" />);
  expect(screen.getByText(/^3\.5 cm since /)).toBeOnTheScreen();
  expect(screen.getByLabelText('Waist over 2 entries')).toBeOnTheScreen();
  // The latest above the chart, and its entry.
  expect(screen.getAllByText('82.5 cm')).toHaveLength(2);
  expect(screen.getByText('86 cm')).toBeOnTheScreen();
});

it('corrects an entry in centimetres', async () => {
  mock([{ kind: 'waist', measuredOn: iso(2), value: 82.5, fromHealth: false, source: null }]);
  await render(<MeasurementScreen kind="waist" />);
  await act(() => fireEvent.press(screen.getByRole('button', { name: /82\.5 cm/ })));
  await act(() => fireEvent.changeText(screen.getByLabelText('Waist in cm'), '81'));
  await act(() => fireEvent.press(screen.getByText('Save')));
  expect(correct).toHaveBeenCalledWith({ kind: 'waist', measuredOn: iso(2), value: 81 });
});

it('keeps an entry saved unchanged as it is, also in inches', async () => {
  mock([{ kind: 'waist', measuredOn: iso(2), value: 10, fromHealth: false, source: null }]);
  jest.mocked(useHeightUnit).mockReturnValue({ data: 'ft' } as never);
  await render(<MeasurementScreen kind="waist" />);
  await act(() => fireEvent.press(screen.getByRole('button', { name: /3\.9 in/ })));
  await act(() => fireEvent.press(screen.getByText('Save')));
  expect(correct).not.toHaveBeenCalled();
  expect(screen.queryByText(/doesn’t look right/)).toBeNull();
});

it('deletes an entry', async () => {
  mock([{ kind: 'waist', measuredOn: iso(2), value: 82.5, fromHealth: false, source: null }]);
  await render(<MeasurementScreen kind="waist" />);
  await act(() => fireEvent.press(screen.getByRole('button', { name: /82\.5 cm/ })));
  await act(() => fireEvent.press(screen.getByText('Delete')));
  expect(remove).toHaveBeenCalledWith({ kind: 'waist', measuredOn: iso(2) });
});

it('marks body fat estimated and says how, without letting an estimate be edited', async () => {
  mock(
    [
      { kind: 'waist', measuredOn: iso(2), value: 82.5, fromHealth: false, source: null },
      { kind: 'neck', measuredOn: iso(2), value: 38, fromHealth: false, source: null },
    ],
    [{ measuredOn: iso(2), value: 14.1, estimated: true }],
  );
  await render(<MeasurementScreen kind="body_fat" />);
  expect(screen.getAllByText('Estimated').length).toBeGreaterThan(0);
  expect(screen.getByText('How it’s estimated')).toBeOnTheScreen();
  expect(screen.getByText('These are estimates, not medical advice.')).toBeOnTheScreen();
  expect(screen.getByText('How we work these out')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: /14\.1 %/ })).toBeNull();
});

it('says estimates are no medical advice while earlier ones are shown under a typed-in value', async () => {
  mock(
    [
      { kind: 'waist', measuredOn: iso(9), value: 84, fromHealth: false, source: null },
      { kind: 'neck', measuredOn: iso(9), value: 38, fromHealth: false, source: null },
      { kind: 'body_fat', measuredOn: iso(2), value: 15, fromHealth: false, source: null },
    ],
    [
      { measuredOn: iso(9), value: 16.2, estimated: true },
      { measuredOn: iso(2), value: 15, estimated: false },
    ],
  );
  await render(<MeasurementScreen kind="body_fat" />);
  expect(screen.getByText('These are estimates, not medical advice.')).toBeOnTheScreen();
});

it('says why there is no estimate without the sex', async () => {
  mock(
    [{ kind: 'body_fat', measuredOn: iso(2), value: 19, fromHealth: false, source: null }],
    [{ measuredOn: iso(2), value: 19, estimated: false }],
    false,
  );
  await render(<MeasurementScreen kind="body_fat" />);
  expect(screen.getByText(/only what you enter is shown/)).toBeOnTheScreen();
});

it('says when a kind has none yet', async () => {
  mock([]);
  await render(<MeasurementScreen kind="calf" />);
  expect(screen.getByText('Nothing logged yet')).toBeOnTheScreen();
});

it('says where the store’s values came from, and that a correction stays', async () => {
  mock([
    { kind: 'waist', measuredOn: iso(3), value: 83, fromHealth: false, source: null },
    { kind: 'waist', measuredOn: iso(0), value: 82.4, fromHealth: true, source: 'Withings' },
  ]);
  await render(<MeasurementScreen kind="waist" />);
  expect(screen.getByText('Today, from Withings')).toBeOnTheScreen();
  // Under its entry, and none under the one entered.
  expect(screen.getAllByText('Withings')).toHaveLength(1);
  expect(
    screen.getByText(
      'Tap an entry to correct it, or one you logged to delete it. A correction stays as you entered it.',
    ),
  ).toBeOnTheScreen();
});

it('says where body fat from the store came from', async () => {
  mock(
    [{ kind: 'body_fat', measuredOn: iso(2), value: 17.6, fromHealth: true, source: null }],
    [{ measuredOn: iso(2), value: 17.6, estimated: false }],
  );
  await render(<MeasurementScreen kind="body_fat" />);
  expect(screen.getByText(/, from your health app$/)).toBeOnTheScreen();
  // Measured, not estimated.
  expect(screen.queryByText('These are estimates, not medical advice.')).toBeNull();
});

it('corrects an entry from the health store but offers no delete, as the store would bring it back', async () => {
  mock([{ kind: 'waist', measuredOn: iso(2), value: 82.4, fromHealth: true, source: 'Withings' }]);
  await render(<MeasurementScreen kind="waist" />);
  await act(() => fireEvent.press(screen.getByRole('button', { name: /Withings/ })));
  expect(screen.getByText('Save')).toBeOnTheScreen();
  expect(screen.queryByText('Delete')).toBeNull();
});

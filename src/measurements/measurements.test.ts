import { supabase } from '@/lib/supabase';
import { act, renderHook, waitFor } from '@/test/render';

import {
  seriesChange,
  seriesOf,
  setMeasurementsOpen,
  setShownKinds,
  useBodyFat,
  useLogMeasurements,
  useMeasurementsOpen,
  useShownKinds,
  type Measurement,
} from './measurements';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));

const upsert = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  upsert.mockResolvedValue({ error: null });
  jest.mocked(supabase.from).mockReturnValue({ upsert } as never);
});

const measurements: Measurement[] = [
  { kind: 'waist', measuredOn: '2026-11-01', value: 86, fromHealth: false, source: null },
  { kind: 'neck', measuredOn: '2026-11-01', value: 38, fromHealth: false, source: null },
  { kind: 'chest', measuredOn: '2026-11-01', value: 100, fromHealth: false, source: null },
  { kind: 'waist', measuredOn: '2026-12-13', value: 82.5, fromHealth: false, source: null },
  { kind: 'body_fat', measuredOn: '2026-11-20', value: 18.9, fromHealth: false, source: null },
];

describe('seriesOf', () => {
  it('takes one kind’s measurements', () => {
    expect(seriesOf('waist', measurements, null)).toEqual([
      { measuredOn: '2026-11-01', value: 86, estimated: false, fromHealth: false, source: null },
      { measuredOn: '2026-12-13', value: 82.5, estimated: false, fromHealth: false, source: null },
    ]);
  });

  it('takes body fat’s days as the database works them out', () => {
    const days = [
      { measuredOn: '2026-11-01', value: 16.9, estimated: true },
      { measuredOn: '2026-11-20', value: 18.9, estimated: false },
    ];
    expect(seriesOf('body_fat', measurements, { days, estimates: true })).toEqual([
      { measuredOn: '2026-11-01', value: 16.9, estimated: true, fromHealth: false, source: null },
      { measuredOn: '2026-11-20', value: 18.9, estimated: false, fromHealth: false, source: null },
    ]);
  });

  it('marks the days the health store gave, with their source', () => {
    const fromStore: Measurement[] = [
      {
        kind: 'body_fat',
        measuredOn: '2026-12-15',
        value: 17.6,
        fromHealth: true,
        source: 'Withings',
      },
      { kind: 'waist', measuredOn: '2026-12-15', value: 82, fromHealth: true, source: null },
    ];
    expect(
      seriesOf('body_fat', fromStore, {
        days: [{ measuredOn: '2026-12-15', value: 17.6, estimated: false }],
        estimates: true,
      }),
    ).toEqual([
      {
        measuredOn: '2026-12-15',
        value: 17.6,
        estimated: false,
        fromHealth: true,
        source: 'Withings',
      },
    ]);
    expect(seriesOf('waist', fromStore, null)).toEqual([
      { measuredOn: '2026-12-15', value: 82, estimated: false, fromHealth: true, source: null },
    ]);
  });

  it('keeps only the body fat entered until they load', () => {
    expect(seriesOf('body_fat', measurements, null)).toEqual([
      { measuredOn: '2026-11-20', value: 18.9, estimated: false, fromHealth: false, source: null },
    ]);
  });
});

describe('seriesChange', () => {
  it('is the change from the first value to the last', () => {
    expect(seriesChange(seriesOf('waist', measurements, null))).toBe(-3.5);
  });

  it('is null with fewer than two', () => {
    expect(seriesChange(seriesOf('chest', measurements, null))).toBeNull();
  });
});

describe('useBodyFat', () => {
  it('reads every day’s body fat, and whether the sex lets it be estimated', async () => {
    jest.mocked(supabase.rpc).mockResolvedValue({
      data: [{ day: '2026-12-13', value: 14.1, estimated: true }],
      error: null,
    } as never);
    const maybeSingle = jest.fn().mockResolvedValue({ data: { sex: 'unspecified' }, error: null });
    jest.mocked(supabase.from).mockReturnValue({ select: () => ({ maybeSingle }) } as never);
    const { result } = await renderHook(() => useBodyFat());
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(supabase.rpc).toHaveBeenCalledWith('body_fat_days', {
      from_day: '1900-01-01',
      to_day: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
    expect(result.current.data).toEqual({
      days: [{ measuredOn: '2026-12-13', value: 14.1, estimated: true }],
      estimates: false,
    });
  });
});

describe('useLogMeasurements', () => {
  it('logs the values given for the day, replacing that day’s', async () => {
    const { result } = await renderHook(() => useLogMeasurements());
    await act(() =>
      result.current.mutateAsync({ day: '2026-12-15', values: { waist: 82, body_fat: 17 } }),
    );
    expect(supabase.from).toHaveBeenCalledWith('body_measurements');
    expect(upsert).toHaveBeenCalledWith(
      [
        { kind: 'waist', measured_on: '2026-12-15', value: 82 },
        { kind: 'body_fat', measured_on: '2026-12-15', value: 17 },
      ],
      { onConflict: 'user_id,kind,measured_on' },
    );
  });

  it('sends nothing without a value', async () => {
    const { result } = await renderHook(() => useLogMeasurements());
    await act(() => result.current.mutateAsync({ day: '2026-12-15', values: {} }));
    expect(upsert).not.toHaveBeenCalled();
  });

  it('fails when the database refuses', async () => {
    upsert.mockResolvedValue({ error: new Error('refused') });
    const { result } = await renderHook(() => useLogMeasurements());
    await act(() => result.current.mutate({ day: '2026-12-15', values: { waist: 82 } }));
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

describe('what the phone remembers', () => {
  it('keeps the measurements closed until opened', async () => {
    const { result } = await renderHook(() => useMeasurementsOpen());
    expect(result.current).toBe(false);
    await act(() => setMeasurementsOpen(true));
    expect(result.current).toBe(true);
    await act(() => setMeasurementsOpen(false));
    expect(result.current).toBe(false);
  });

  it('shows every kind but the calf until chosen, then the ones chosen', async () => {
    const { result } = await renderHook(() => useShownKinds());
    expect(result.current).toEqual([
      'waist',
      'hips',
      'chest',
      'neck',
      'upper_arm',
      'thigh',
      'body_fat',
    ]);
    await act(() => setShownKinds(['waist', 'calf']));
    expect(result.current).toEqual(['waist', 'calf']);
    await act(() => setShownKinds([]));
    expect(result.current).toEqual([]);
  });
});

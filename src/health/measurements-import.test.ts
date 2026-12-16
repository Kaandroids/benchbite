import { supabase } from '@/lib/supabase';
import { createTestQueryClient } from '@/test/render';

import { setHealthConnected, setReadSync } from './connection';
import { importHealthMeasurements, latestPerKindAndDay } from './measurements-import';
import { measurementsSince } from './platform';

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
jest.mock('@/lib/supabase', () => ({
  supabase: { rpc: jest.fn(), auth: { getSession: jest.fn() } },
}));

const signedIn = (userId: string) =>
  jest
    .mocked(supabase.auth.getSession)
    .mockResolvedValue({ data: { session: { user: { id: userId } } }, error: null } as never);

const NOW = new Date(2026, 11, 16, 9, 0);
const at = (day: number, hour: number) => new Date(2026, 11, day, hour, 0);

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: NOW, advanceTimers: true });
  setHealthConnected(true);
  setReadSync('measurements', 'on');
  signedIn('user-1');
  jest.mocked(measurementsSince).mockResolvedValue([
    { at: at(16, 7), kind: 'body_fat', value: 17.6, source: 'Withings' },
    { at: at(16, 7), kind: 'waist', value: 82.4, source: 'Withings' },
  ] as never);
  jest.mocked(supabase.rpc).mockResolvedValue({ data: 2, error: null } as never);
});
afterEach(() => jest.useRealTimers());

it('keeps the latest of each kind and day, oldest day first', () => {
  expect(
    latestPerKindAndDay([
      { at: at(16, 21), kind: 'body_fat', value: 17.2, source: 'Eufy' },
      { at: at(15, 7), kind: 'body_fat', value: 18, source: null },
      { at: at(16, 7), kind: 'body_fat', value: 17.6, source: 'Withings' },
      { at: at(16, 7), kind: 'waist', value: 82.4, source: 'Withings' },
    ]),
  ).toEqual([
    { day: '2026-12-15', kind: 'body_fat', value: 18, source: null },
    { day: '2026-12-16', kind: 'body_fat', value: 17.2, source: 'Eufy' },
    { day: '2026-12-16', kind: 'waist', value: 82.4, source: 'Withings' },
  ]);
});

it('reads the last 30 days and sends the latest of each, then refreshes the measurements', async () => {
  const queryClient = createTestQueryClient();
  const invalidate = jest.spyOn(queryClient, 'invalidateQueries');

  expect(await importHealthMeasurements(queryClient)).toBe(true);

  expect(jest.mocked(measurementsSince).mock.calls[0]![0]).toEqual(new Date(2026, 10, 17));
  expect(supabase.rpc).toHaveBeenCalledWith('import_body_measurements', {
    measurements: [
      { day: '2026-12-16', kind: 'body_fat', value: 17.6, source: 'Withings' },
      { day: '2026-12-16', kind: 'waist', value: 82.4, source: 'Withings' },
    ],
    today: '2026-12-16',
  });
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['body-measurements'] });
});

it('refreshes nothing when nothing changed', async () => {
  jest.mocked(supabase.rpc).mockResolvedValue({ data: 0, error: null } as never);
  const queryClient = createTestQueryClient();
  const invalidate = jest.spyOn(queryClient, 'invalidateQueries');

  expect(await importHealthMeasurements(queryClient)).toBe(false);
  expect(invalidate).not.toHaveBeenCalled();
});

it('sends nothing without a measurement', async () => {
  jest.mocked(measurementsSince).mockResolvedValue([]);

  expect(await importHealthMeasurements(createTestQueryClient())).toBe(false);
  expect(supabase.rpc).not.toHaveBeenCalled();
});

it('says when the measurements could not be sent', async () => {
  jest.mocked(supabase.rpc).mockResolvedValue({ data: null, error: new Error('offline') } as never);

  await expect(importHealthMeasurements(createTestQueryClient())).rejects.toThrow('offline');
});

it('reads nothing while they are not read or the store not connected', async () => {
  setReadSync('measurements', 'off');
  expect(await importHealthMeasurements(createTestQueryClient())).toBe(false);
  setReadSync('measurements', null);
  expect(await importHealthMeasurements(createTestQueryClient())).toBe(false);
  setReadSync('measurements', 'on');
  setHealthConnected(false);
  expect(await importHealthMeasurements(createTestQueryClient())).toBe(false);

  expect(measurementsSince).not.toHaveBeenCalled();
});

it('sends nothing when another user signed in while the store was read', async () => {
  jest.mocked(measurementsSince).mockImplementation(async () => {
    signedIn('user-2');
    return [{ at: at(16, 7), kind: 'body_fat', value: 17.6, source: 'Withings' }];
  });

  expect(await importHealthMeasurements(createTestQueryClient())).toBe(false);
  expect(supabase.rpc).not.toHaveBeenCalled();
});

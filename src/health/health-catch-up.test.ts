import { logsWithoutHealth, recentLogs } from '@/history/history';
import { supabase } from '@/lib/supabase';
import { createTestQueryClient } from '@/test/render';

import {
  olderLogsReadOn,
  setHealthConnected,
  setOlderLogsReadOn,
  setWriteSince,
} from './connection';
import { afterWorkoutLogged, catchUpWorkoutHealth, OLDER_LOGS_FOR_MS } from './health-catch-up';
import { saveWorkout, workoutStats, writeAllowed } from './platform';
import { READ_FOR_MS } from './workout-health';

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
jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('@/history/history', () => ({
  LOGS_KEY: ['workout-logs'],
  recentLogs: jest.fn(),
  logsWithoutHealth: jest.fn(),
}));

const STATS = {
  heartRate: { average: 131.6, max: 168 },
  activeKcal: 411.7,
  source: 'Apple Watch',
  samples: null,
};
const log = (id: number) => ({
  id,
  kcal: 300,
  startedAt: new Date('2026-11-08T18:04:00Z'),
  finishedAt: new Date('2026-11-08T18:56:00Z'),
});

beforeEach(() => {
  jest.clearAllMocks();
  setHealthConnected(true);
  jest.mocked(workoutStats).mockResolvedValue(STATS);
  jest.mocked(recentLogs).mockResolvedValue([log(7), log(8)]);
  jest.mocked(logsWithoutHealth).mockResolvedValue([]);
  jest.mocked(supabase.rpc).mockResolvedValue({ data: true, error: null } as never);
});

it('reads the last day’s workouts again and sends each read, then refreshes the logs', async () => {
  const queryClient = createTestQueryClient();
  const invalidate = jest.spyOn(queryClient, 'invalidateQueries');

  expect(await catchUpWorkoutHealth(queryClient)).toBe(true);

  const since = jest.mocked(recentLogs).mock.calls[0]![0];
  expect(Date.now() - since.getTime()).toBeCloseTo(24 * 3600 * 1000, -4);
  expect(supabase.rpc).toHaveBeenCalledTimes(2);
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['workout-logs'] });
});

it('refreshes nothing when no read changed a log', async () => {
  jest.mocked(supabase.rpc).mockResolvedValue({ data: false, error: null } as never);
  const queryClient = createTestQueryClient();
  const invalidate = jest.spyOn(queryClient, 'invalidateQueries');

  expect(await catchUpWorkoutHealth(queryClient)).toBe(false);

  expect(invalidate).not.toHaveBeenCalled();
});

it('goes on after a log that fails, as one deleted meanwhile', async () => {
  jest
    .mocked(supabase.rpc)
    .mockResolvedValueOnce({ data: null, error: { code: 'BB013' } } as never)
    .mockResolvedValueOnce({ data: true, error: null } as never);
  const queryClient = createTestQueryClient();
  const invalidate = jest.spyOn(queryClient, 'invalidateQueries');

  expect(await catchUpWorkoutHealth(queryClient)).toBe(true);

  expect(supabase.rpc).toHaveBeenCalledTimes(2);
  expect(invalidate).toHaveBeenCalled();
});

it('reads the month’s older workouts that keep nothing once a day, and again once connected anew', async () => {
  setOlderLogsReadOn(null);
  jest.mocked(recentLogs).mockResolvedValue([]);
  jest.mocked(logsWithoutHealth).mockResolvedValue([log(5)]);
  const queryClient = createTestQueryClient();

  expect(await catchUpWorkoutHealth(queryClient)).toBe(true);
  const [since, until] = jest.mocked(logsWithoutHealth).mock.calls[0]!;
  expect(until.getTime() - since.getTime()).toBeCloseTo(OLDER_LOGS_FOR_MS - READ_FOR_MS, -4);
  expect(supabase.rpc).toHaveBeenCalledTimes(1);
  expect(olderLogsReadOn()).not.toBeNull();

  // Not again the same day.
  await catchUpWorkoutHealth(queryClient);
  expect(logsWithoutHealth).toHaveBeenCalledTimes(1);

  // Connected again, as after the app was installed anew, at once.
  setHealthConnected(false);
  setHealthConnected(true);
  await catchUpWorkoutHealth(queryClient);
  expect(logsWithoutHealth).toHaveBeenCalledTimes(2);
});

it('does nothing while the store is not connected', async () => {
  setHealthConnected(false);
  expect(await catchUpWorkoutHealth(createTestQueryClient())).toBe(false);
  expect(recentLogs).not.toHaveBeenCalled();
});

describe('afterWorkoutLogged', () => {
  beforeEach(() => {
    setWriteSince(new Date('2026-11-08T12:00:00Z'));
    jest.mocked(writeAllowed).mockResolvedValue(true);
  });

  it('keeps what the watch measured, then saves the workout with the calories that gives it', async () => {
    const order: string[] = [];
    jest.mocked(supabase.rpc).mockImplementation((async () => {
      order.push('kept');
      return { data: true, error: null };
    }) as never);
    jest.mocked(recentLogs).mockImplementation(async () => {
      order.push('saved');
      return [log(7)];
    });
    await afterWorkoutLogged(createTestQueryClient(), 7, STATS);
    expect(order).toEqual(['kept', 'saved']);
    expect(saveWorkout).toHaveBeenCalled();
  });

  it('refreshes other apps’ workouts, among which the log may hide a watch’s copy', async () => {
    const queryClient = createTestQueryClient();
    const invalidate = jest.spyOn(queryClient, 'invalidateQueries');
    await afterWorkoutLogged(queryClient, 7, null);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['outside-workouts'] });
  });

  it('leaves a workout the watch followed to the watch, which saves its own', async () => {
    await afterWorkoutLogged(createTestQueryClient(), 7, STATS, { followedOnWatch: true });
    expect(saveWorkout).not.toHaveBeenCalled();
  });

  it('still saves a workout without a heart rate, keeping nothing', async () => {
    await afterWorkoutLogged(createTestQueryClient(), 7, { ...STATS, heartRate: null });
    expect(supabase.rpc).not.toHaveBeenCalled();
    expect(saveWorkout).toHaveBeenCalled();
  });
});

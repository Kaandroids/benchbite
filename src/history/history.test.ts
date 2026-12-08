import { supabase } from '@/lib/supabase';
import { act, createTestQueryClient, renderHook, waitFor } from '@/test/render';

import {
  logsWithoutHealth,
  byExercise,
  byWeek,
  rangesOfPages,
  doneOf,
  durationMinutes,
  fetchLogSummaries,
  useDeleteLog,
  weekLogsKey,
  useEditLog,
  useLoggedSets,
  useLogSummaries,
  useLogSummary,
  useRecentLogs,
  withSkipped,
  type LogSummary,
} from './history';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));

const log = (id: number, started: string, minutes: number): LogSummary => {
  const startedAt = new Date(started);
  return {
    id,
    workoutId: 1,
    name: null,
    type: 'push',
    startedAt,
    finishedAt: new Date(startedAt.getTime() + minutes * 60_000),
    exercises: 6,
    plannedExercises: null,
    sets: 10,
    plannedSets: null,
    kilograms: 1000,
    heartRateAvg: null,
    heartRateMax: null,
    healthSource: null,
    kcal: 300,
    kcalSource: 'minutes',
    plannedExerciseIds: null,
    alternative: null,
  };
};

beforeEach(() => jest.clearAllMocks());

describe('fetchLogSummaries', () => {
  it('reads a page of the summaries, latest first', async () => {
    const limit = jest.fn().mockResolvedValue({
      data: [
        {
          id: 7,
          workout_id: null,
          name: 'Arms',
          type: null,
          started_at: '2026-10-23T16:00:00Z',
          finished_at: '2026-10-23T16:52:00Z',
          exercises: 6,
          planned_exercises: 8,
          sets: 17,
          planned_sets: 24,
          kilograms: 6240.5,
          estimated_kcal: null,
          heart_rate_avg: null,
          heart_rate_max: null,
          active_kcal: null,
          health_source: null,
          kcal: null,
          kcal_source: null,
          planned_exercise_ids: ['curl', 'dips'],
          alternative_name: null,
          alternative_position: 2,
        },
      ],
      error: null,
    });
    const order = jest.fn();
    const or = jest.fn();
    const query = { or, order, limit };
    order.mockReturnValue(query);
    or.mockReturnValue(query);
    jest.mocked(supabase.from).mockReturnValue({ select: () => query } as never);
    const {
      logs: [summary],
      next,
    } = await fetchLogSummaries(30, { finishedAt: '2026-10-24T10:00:00.123456+00:00', id: 9 });
    expect(supabase.from).toHaveBeenCalledWith('workout_log_summaries');
    expect(or).toHaveBeenCalledWith(
      'finished_at.lt."2026-10-24T10:00:00.123456+00:00",' +
        'and(finished_at.eq."2026-10-24T10:00:00.123456+00:00",id.lt.9)',
    );
    expect(order.mock.calls).toEqual([
      ['finished_at', { ascending: false }],
      ['id', { ascending: false }],
    ]);
    expect(limit).toHaveBeenCalledWith(30);
    // A short page is the last one.
    expect(next).toBeUndefined();
    expect(summary).toEqual({
      id: 7,
      workoutId: null,
      name: 'Arms',
      type: null,
      startedAt: new Date('2026-10-23T16:00:00Z'),
      finishedAt: new Date('2026-10-23T16:52:00Z'),
      exercises: 6,
      plannedExercises: 8,
      sets: 17,
      plannedSets: 24,
      kilograms: 6240.5,
      heartRateAvg: null,
      heartRateMax: null,
      healthSource: null,
      kcal: null,
      kcalSource: null,
      plannedExerciseIds: ['curl', 'dips'],
      // An unnamed alternative keeps its position, for "Alternative 2".
      alternative: { name: null, position: 2 },
    });
    expect(durationMinutes(summary!)).toBe(52);
  });
});

describe('logsWithoutHealth', () => {
  it('finds the logs between two times that keep no heart rate, the latest 20', async () => {
    const limit = jest.fn().mockResolvedValue({
      data: [{ id: 5, started_at: '2026-11-26T07:19:26Z', finished_at: '2026-11-26T07:57:58Z' }],
      error: null,
    });
    const is = jest.fn();
    const gte = jest.fn();
    const lt = jest.fn();
    const order = jest.fn();
    const query = { is, gte, lt, order, limit };
    for (const step of [is, gte, lt, order]) step.mockReturnValue(query);
    jest.mocked(supabase.from).mockReturnValue({ select: () => query } as never);
    const since = new Date('2026-11-01T00:00:00Z');
    const until = new Date('2026-11-30T00:00:00Z');

    await expect(logsWithoutHealth(since, until)).resolves.toEqual([
      {
        id: 5,
        startedAt: new Date('2026-11-26T07:19:26Z'),
        finishedAt: new Date('2026-11-26T07:57:58Z'),
      },
    ]);
    expect(is).toHaveBeenCalledWith('heart_rate_max', null);
    expect(gte).toHaveBeenCalledWith('finished_at', since.toISOString());
    expect(lt).toHaveBeenCalledWith('finished_at', until.toISOString());
    expect(order).toHaveBeenCalledWith('finished_at', { ascending: false });
    expect(limit).toHaveBeenCalledWith(20);
  });
});

describe('useLoggedSets', () => {
  it('reads the sets of a log in order', async () => {
    const second = jest.fn().mockResolvedValue({
      data: [
        {
          exercise_position: 0,
          set_position: 0,
          exercise_id: 'bench',
          weight_kg: 80,
          reps: 8,
          seconds: null,
          meters: null,
          done_at: '2026-10-23T16:10:00Z',
        },
      ],
      error: null,
    });
    const eq = jest.fn(() => ({ order: () => ({ order: second }) }));
    jest.mocked(supabase.from).mockReturnValue({ select: () => ({ eq }) } as never);
    const { result } = await renderHook(() => useLoggedSets(7), {
      queryClient: createTestQueryClient(),
    });
    await waitFor(() => expect(result.current.data).toHaveLength(1));
    expect(eq).toHaveBeenCalledWith('log_id', 7);
    expect(result.current.data?.[0]).toEqual({
      exercisePosition: 0,
      exerciseId: 'bench',
      weightKg: 80,
      reps: 8,
      seconds: null,
      meters: null,
      doneAt: new Date('2026-10-23T16:10:00Z'),
    });
  });
});

describe('useDeleteLog', () => {
  it('deletes the log and loads the lists again, not the log itself', async () => {
    const eq = jest.fn().mockResolvedValue({ error: null });
    jest.mocked(supabase.from).mockReturnValue({ delete: () => ({ eq }) } as never);
    const queryClient = createTestQueryClient();
    const invalidate = jest.spyOn(queryClient, 'invalidateQueries').mockResolvedValue();
    const { result } = await renderHook(() => useDeleteLog(), { queryClient });
    await act(() => result.current.mutateAsync(1));
    expect(eq).toHaveBeenCalledWith('id', 1);
    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual([
      ['workout-logs', 'all'],
      ['workout-logs', 'recent'],
      ['workout-logs', 'week'],
      ['workout-logs', 'exercise'],
      // The Progress tab's heat map and the streak count the day's workouts.
      ['workout-logs', 'days'],
      ['workout-logs', 'records'],
      // It may have held the highest heart rate the zones are counted from.
      ['workout-logs', 'max-heart-rate'],
      ['streak'],
      // A watch's copy of it among other apps' workouts shows again.
      ['outside-workouts'],
    ]);
    // A past week's workouts are under the week's.
    expect(weekLogsKey(new Date(2026, 9, 14)).slice(0, 2)).toEqual(['workout-logs', 'week']);
  });
});

describe('useEditLog', () => {
  it('replaces the sets in their places and loads every log again', async () => {
    jest.mocked(supabase.rpc).mockResolvedValue({ error: null } as never);
    const queryClient = createTestQueryClient();
    const invalidate = jest.spyOn(queryClient, 'invalidateQueries').mockResolvedValue();
    const { result } = await renderHook(() => useEditLog(), { queryClient });
    const hold = { weightKg: null, reps: null, seconds: 50, meters: null, doneAt: null };
    await act(() =>
      result.current.mutateAsync({
        id: 7,
        exercises: [
          { place: 0, exerciseId: 'Plank', sets: [hold] },
          { place: 2, exerciseId: 'Pushups', sets: [] },
          { place: 3, exerciseId: 'Plank', sets: [hold] },
        ],
      }),
    );
    // Place 1 had no exercise left to name, and stays a gap.
    expect(supabase.rpc).toHaveBeenCalledWith('edit_workout_log', {
      log_id: 7,
      log: {
        exercises: [
          { exerciseId: 'Plank', sets: [hold] },
          { exerciseId: null, sets: [] },
          { exerciseId: 'Pushups', sets: [] },
          { exerciseId: 'Plank', sets: [hold] },
        ],
      },
    });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['workout-logs'] });
  });

  it('fails when the edit is rejected', async () => {
    jest.mocked(supabase.rpc).mockResolvedValue({ error: { code: 'BB010' } } as never);
    const { result } = await renderHook(() => useEditLog());
    await act(() =>
      expect(result.current.mutateAsync({ id: 7, exercises: [] })).rejects.toEqual({
        code: 'BB010',
      }),
    );
  });
});

describe('byExercise', () => {
  const set = (exercisePosition: number, exerciseId: string, reps: number) => ({
    exercisePosition,
    exerciseId,
    weightKg: null,
    reps,
    seconds: null,
    meters: null,
    doneAt: null,
  });

  it('groups the sets by exercise, keeping an exercise done twice apart', () => {
    const groups = byExercise([set(0, 'a', 1), set(0, 'a', 2), set(1, 'b', 3), set(2, 'a', 4)]);
    expect(groups.map((group) => [group.exerciseId, group.sets.map((s) => s.reps)])).toEqual([
      ['a', [1, 2]],
      ['b', [3]],
      ['a', [4]],
    ]);
  });
});

describe('withSkipped', () => {
  const set = (exercisePosition: number, exerciseId: string) => ({
    exercisePosition,
    exerciseId,
    weightKg: null,
    reps: 8,
    seconds: null,
    meters: null,
    doneAt: null,
  });
  const shape = (exercises: ReturnType<typeof withSkipped>) =>
    exercises.map((exercise) => [exercise.exerciseId, exercise.sets.length]);

  it('puts the skipped exercises of the workout in their places', () => {
    expect(shape(withSkipped([set(0, 'a'), set(2, 'c')], ['a', 'b', 'c', 'd']))).toEqual([
      ['a', 1],
      ['b', 0],
      ['c', 1],
      ['d', 0],
    ]);
  });

  it('leaves out an exercise logged in another place, and keeps what the workout lost', () => {
    expect(shape(withSkipped([set(0, 'a'), set(3, 'x')], ['b', 'a']))).toEqual([
      ['a', 1],
      ['x', 1],
    ]);
  });
});

describe('useLogSummaries', () => {
  it('loads each page after the last workout of the one before, until a page is short', async () => {
    const log = (id: number) => ({
      id,
      started_at: '2026-10-23T16:00:00Z',
      finished_at: `2026-10-23T17:00:00.${String(id).padStart(6, '0')}+00:00`,
    });
    const limit = jest
      .fn()
      .mockResolvedValueOnce({
        data: Array.from({ length: 30 }, (_, i) => log(100 - i)),
        error: null,
      })
      .mockResolvedValueOnce({ data: [log(1)], error: null });
    const or = jest.fn();
    const summaries = { order: () => summaries, or, limit };
    or.mockReturnValue(summaries);
    jest.mocked(supabase.from).mockReturnValue({ select: () => summaries } as never);
    const { result } = await renderHook(() => useLogSummaries(), {
      queryClient: createTestQueryClient(),
    });
    await waitFor(() => expect(result.current.hasNextPage).toBe(true));
    expect(or).not.toHaveBeenCalled();
    await act(async () => {
      await result.current.fetchNextPage();
    });
    await waitFor(() => expect(result.current.data?.pages).toHaveLength(2));
    expect(or).toHaveBeenCalledWith(
      'finished_at.lt."2026-10-23T17:00:00.000071+00:00",' +
        'and(finished_at.eq."2026-10-23T17:00:00.000071+00:00",id.lt.71)',
    );
    expect(result.current.data?.pages.flatMap((page) => page.logs)).toHaveLength(31);
    expect(result.current.hasNextPage).toBe(false);
  });
});

describe('useRecentLogs', () => {
  it('loads the latest logs and counts this week', async () => {
    const limit = jest.fn().mockResolvedValue({ data: [], error: null });
    const gte = jest.fn().mockResolvedValue({ count: 2, error: null });
    const summaries = { order: () => summaries, limit };
    jest
      .mocked(supabase.from)
      .mockImplementation(
        (table: string) =>
          (table === 'workout_logs'
            ? { select: () => ({ gte }) }
            : { select: () => summaries }) as never,
      );
    const { result } = await renderHook(() => useRecentLogs(3), {
      queryClient: createTestQueryClient(),
    });
    await waitFor(() => expect(result.current.data).toEqual({ latest: [], thisWeek: 2 }));
    expect(limit).toHaveBeenCalledWith(3);
  });
});

describe('useLogSummary', () => {
  it('loads one log, or null', async () => {
    const maybeSingle = jest.fn().mockResolvedValue({ data: null, error: null });
    const eq = jest.fn(() => ({ maybeSingle }));
    jest.mocked(supabase.from).mockReturnValue({ select: () => ({ eq }) } as never);
    const { result } = await renderHook(() => useLogSummary(9), {
      queryClient: createTestQueryClient(),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBeNull();
    expect(eq).toHaveBeenCalledWith('id', 9);
  });
});

describe('doneOf', () => {
  it('shows what was done of the plan, or only what was done when all of it was', () => {
    expect(doneOf(7, 8)).toBe('7/8');
    expect(doneOf(8, 8)).toBe('8');
    expect(doneOf(9, 8)).toBe('9');
    expect(doneOf(5, null)).toBe('5');
  });
});

describe('byWeek', () => {
  it('groups workouts by week, latest first, with their minutes', () => {
    const weeks = byWeek([
      log(3, '2026-10-23T18:00', 52),
      log(2, '2026-10-19T18:00', 48),
      log(1, '2026-10-16T18:00', 55),
    ]);
    expect(weeks.map((week) => [week.start, week.logs.map((l) => l.id), week.minutes])).toEqual([
      [new Date(2026, 9, 19), [3, 2], 100],
      [new Date(2026, 9, 12), [1], 55],
    ]);
  });
  it('puts other entries among them by when they started, outside the count and minutes', () => {
    const run = { key: 'run', startedAt: new Date('2026-10-21T07:00') };
    const ride = { key: 'ride', startedAt: new Date('2026-10-14T07:00') };
    const weeks = byWeek(
      [log(3, '2026-10-23T18:00', 52), log(2, '2026-10-19T18:00', 48)],
      [run, ride],
    );
    expect(
      weeks.map((week) => [
        week.start,
        week.entries.map((entry) => (entry.kind === 'log' ? entry.log.id : entry.other.key)),
        week.logs.length,
        week.minutes,
      ]),
    ).toEqual([
      [new Date(2026, 9, 19), [3, 'run', 2], 2, 100],
      [new Date(2026, 9, 12), ['ride'], 0, 0],
    ]);
  });
});

describe('rangesOfPages', () => {
  const [w3, w2, w1] = [
    log(3, '2026-10-23T18:00', 52),
    log(2, '2026-10-14T18:00', 48),
    log(1, '2026-10-05T18:00', 55),
  ];

  it('gives each page the weeks it reaches, the latest open above', () => {
    expect(rangesOfPages([{ logs: [w3] }, { logs: [w2] }], true)).toEqual([
      { from: new Date(2026, 9, 19), to: null },
      { from: new Date(2026, 9, 12), to: new Date(2026, 9, 19) },
    ]);
  });

  it('opens the last page’s range once there are no more pages', () => {
    expect(rangesOfPages([{ logs: [w3] }, { logs: [w2, w1] }], false)).toEqual([
      { from: new Date(2026, 9, 19), to: null },
      { from: null, to: new Date(2026, 9, 19) },
    ]);
  });

  it('adds no range for a page that reaches no further week', () => {
    const sameWeek = log(4, '2026-10-20T18:00', 40);
    expect(rangesOfPages([{ logs: [w3] }, { logs: [sameWeek] }], true)).toEqual([
      { from: new Date(2026, 9, 19), to: null },
    ]);
  });

  it('reads everything without any logs', () => {
    expect(rangesOfPages([{ logs: [] }], false)).toEqual([{ from: null, to: null }]);
  });
});

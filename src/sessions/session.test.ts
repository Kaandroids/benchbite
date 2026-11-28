import type { LibraryExercise } from '@/exercises/library';
import { Storage } from 'expo-sqlite/kv-store';

import { toIsoDate } from '@/i18n/dates';
import type { SetKind } from '@/sets/fields';
import { MAX_SETS } from '@/sets/values';
import { act, renderHook } from '@/test/render';
import { testExercise, testWorkout } from '@/workouts/test-data';

import {
  addSet,
  changeRest,
  clockSeconds,
  endSession,
  useEndedSessions,
  isLeftOpen,
  lastActivity,
  markDone,
  MAX_WORKOUT_MS,
  openExercise,
  ownSetTargets,
  resetSessionStore,
  sessionTotals,
  setValues,
  startClock,
  startSession,
  stopClock,
  supersetRound,
  toggleDoneUnchecked,
  toLog,
  type Session,
  updateSession,
  useActiveSession,
} from './session';

// The test environment has no native crypto; each workout still gets an id of its own.
jest.mock('expo-crypto', () => {
  let count = 0;
  return {
    randomUUID: () => `00000000-0000-4000-8000-${String((count += 1)).padStart(12, '0')}`,
  };
});
jest.mock('expo-sqlite/kv-store', () => {
  const items = new Map<string, string>();
  return {
    Storage: {
      items,
      getItemSync: jest.fn((key: string) => items.get(key) ?? null),
      setItemSync: jest.fn((key: string, value: string) => {
        items.set(key, value);
      }),
      removeItemSync: jest.fn((key: string) => items.delete(key)),
    },
  };
});

const NOW = 1_800_000_000_000;

const PUSH = testWorkout(7, {
  type: 'push',
  exercises: [
    testExercise('bench', { sets: 2, restSeconds: 90 }),
    testExercise('plank', { sets: 1, target: { seconds: 45, meters: null }, restSeconds: 0 }),
    testExercise('rowing', { sets: 1, target: { seconds: null, meters: 2000 }, restSeconds: 0 }),
  ],
});

/** The metrics of no exercise, as while the library loads. */
const noLibrary = () => undefined;

const start = (last = {}) => startSession('user-a', PUSH, last, { now: NOW });

beforeEach(() => {
  (Storage as unknown as { items: Map<string, string> }).items.clear();
  resetSessionStore();
});

describe('startSession', () => {
  it('starts the workout, filled in from last time', () => {
    const session = start({
      bench: [{ weightKg: 80, reps: 8, seconds: null, meters: null }],
    });
    expect(session.exercises.map((exercise) => exercise.exerciseId)).toEqual([
      'bench',
      'plank',
      'rowing',
    ]);
    // A second set without one last time repeats the last set.
    expect(session.exercises[0]?.sets).toEqual([
      { weightKg: 80, reps: 8, seconds: null, meters: null, done: false },
      { weightKg: 80, reps: 8, seconds: null, meters: null, done: false },
    ]);
  });

  it('starts each set from its target, and the rest from last time', () => {
    const session = startSession(
      'user-a',
      PUSH,
      {
        bench: [{ weightKg: 80, reps: 8, seconds: null, meters: null }],
        plank: [{ weightKg: null, reps: null, seconds: 40, meters: null }],
      },
      {
        now: NOW,
        targets: {
          0: { exerciseId: 'bench', sets: [{ weightKg: 82.5, reps: 8, seconds: null }] },
          1: { exerciseId: 'plank', sets: [{ weightKg: null, reps: null, seconds: 45 }] },
        },
      },
    );
    // The second bench set has no target, as an exercise has one per set or none.
    expect(session.exercises[0]?.sets).toEqual([
      { weightKg: 82.5, reps: 8, seconds: null, meters: null, done: false },
      { weightKg: 80, reps: 8, seconds: null, meters: null, done: false },
    ]);
    // A target time is kept beside the time, which the clock measures.
    expect(session.exercises[1]?.sets[0]).toMatchObject({ seconds: null, targetSeconds: 45 });
    expect(session.exercises[2]?.sets[0]).not.toHaveProperty('targetSeconds');
    // A set added aims for the last set's time.
    expect(addSet(session, 1).exercises[1]?.sets[1]).toMatchObject({ targetSeconds: 45 });
  });

  it('starts from last time where the targets are for another exercise at its place', () => {
    // The workout changed since the app read it: the squat's targets are now first.
    const session = startSession(
      'user-a',
      PUSH,
      { bench: [{ weightKg: 80, reps: 8, seconds: null, meters: null }] },
      {
        now: NOW,
        targets: { 0: { exerciseId: 'squat', sets: [{ weightKg: 120, reps: 5, seconds: null }] } },
      },
    );
    expect(session.exercises[0]?.sets[0]).toMatchObject({ weightKg: 80, reps: 8 });
  });

  it('gives the own targets the workout holds, for every set, by the place of their exercise', () => {
    const workout = testWorkout(8, {
      exercises: [
        testExercise('squat'),
        testExercise('bench', {
          sets: 3,
          setTargets: [
            { weightKg: 80, reps: 10, seconds: null },
            { weightKg: 85, reps: 8, seconds: null },
          ],
        }),
      ],
    });
    expect(ownSetTargets(workout)).toEqual({
      1: {
        exerciseId: 'bench',
        sets: [
          { weightKg: 80, reps: 10, seconds: null },
          { weightKg: 85, reps: 8, seconds: null },
          { weightKg: 85, reps: 8, seconds: null },
        ],
      },
    });
  });

  it('starts on the watch too only when asked to', () => {
    expect(start().watchFollows).toBeUndefined();
    expect(startSession('user-a', PUSH, {}, { now: NOW, watchFollows: true }).watchFollows).toBe(
      true,
    );
  });

  it('fills in the target without a last time', () => {
    const session = start();
    expect(session.exercises[0]?.sets[0]).toMatchObject({ weightKg: null, reps: 12 });
    // The time is left to the clock, so that a target is not taken for one already done.
    expect(session.exercises[1]?.sets[0]).toMatchObject({ seconds: null, meters: null });
    expect(session.exercises[2]?.sets[0]).toMatchObject({ seconds: null, meters: 2000 });
  });

  it('keeps the session on the device for the user who started it', async () => {
    start();
    resetSessionStore();
    const { result } = await renderHook(() => useActiveSession('user-a'));
    expect(result.current?.workoutId).toBe(7);
    const other = await renderHook(() => useActiveSession('user-b'));
    expect(other.result.current).toBeNull();
    await act(() => endSession({ saved: false }));
    expect(result.current).toBeNull();
  });

  it('keeps how the latest workouts ended, for the watch that followed them', async () => {
    const first = start();
    const { result } = await renderHook(() => useEndedSessions());
    expect(result.current).toEqual([]);
    await act(() => endSession({ saved: true, endedAt: NOW + 3_600_000 }));
    const second = start();
    await act(() => endSession({ saved: false }));
    expect(result.current).toEqual([
      { id: second.id, startedAt: NOW, saved: false },
      { id: first.id, startedAt: NOW, saved: true, endedAt: NOW + 3_600_000 },
    ]);
    // Kept on the device, as the watch may hear of them only later.
    resetSessionStore();
    const later = await renderHook(() => useEndedSessions());
    expect(later.result.current).toHaveLength(2);
  });
});

describe('logging sets', () => {
  it('keeps when a set last changed, which a late change from the watch is checked against', () => {
    let session = setValues(start(), 0, 0, { weightKg: 60 }, NOW + 1000);
    session = toggleDoneUnchecked(session, 0, 0, NOW + 2000);
    session = toggleDoneUnchecked(session, 0, 0, NOW + 3000);
    expect(session.exercises[0]?.sets[0]).toMatchObject({
      valuesAt: { weightKg: NOW + 1000 },
      doneChangedAt: NOW + 3000,
    });
    // The weight it carried to the next set is no change made to that set.
    expect(session.exercises[0]?.sets[1]?.valuesAt).toBeUndefined();
  });

  it('marks a set done and starts the rest', () => {
    const session = toggleDoneUnchecked(start(), 0, 0, NOW);
    expect(session.exercises[0]?.sets[0]?.done).toBe(true);
    expect(session.rest).toEqual({ endsAt: NOW + 90_000, seconds: 90 });
    expect(toggleDoneUnchecked(session, 0, 0, NOW).exercises[0]?.sets[0]?.done).toBe(false);
  });

  it('ends the running rest when a set is ticked, starting its own if its exercise has one', () => {
    const benched = toggleDoneUnchecked(start(), 0, 0, NOW);
    // The plank has no rest, so the bench press's ends with nothing after it.
    expect(toggleDoneUnchecked(benched, 1, 0, NOW + 60_000).rest).toBeNull();
    expect(toggleDoneUnchecked(benched, 0, 1, NOW + 60_000).rest).toEqual({
      endsAt: NOW + 150_000,
      seconds: 90,
    });
  });

  it('ends the running rest when a set is unticked', () => {
    const first = toggleDoneUnchecked(start(), 0, 0, NOW);
    expect(toggleDoneUnchecked(first, 0, 0, NOW + 1000).rest).toBeNull();
    const second = toggleDoneUnchecked(first, 0, 1, NOW + 60_000);
    expect(toggleDoneUnchecked(second, 0, 0, NOW + 61_000).rest).toBeNull();
  });

  it('opens the next exercise after the last set', () => {
    let session = toggleDoneUnchecked(start(), 0, 0, NOW);
    expect(session.current).toBe(0);
    session = toggleDoneUnchecked(session, 0, 1, NOW);
    expect(session.current).toBe(1);
  });

  it('carries a weight to the later sets that have none', () => {
    let session = setValues(start(), 0, 1, { weightKg: 60 });
    session = addSet(session, 0);
    session = setValues(session, 0, 0, { weightKg: 44 });
    expect(session.exercises[0]?.sets.map((s) => s.weightKg)).toEqual([44, 60, 60]);
    session = setValues(session, 0, 1, { weightKg: null });
    session = toggleDoneUnchecked(session, 0, 2, NOW);
    session = setValues(session, 0, 0, { weightKg: 50 });
    // The emptied set takes it, the done one keeps its own.
    expect(session.exercises[0]?.sets.map((s) => s.weightKg)).toEqual([50, 50, 60]);
  });

  it('carries the weight as it is typed, digit by digit', () => {
    let session = setValues(start(), 0, 0, { weightKg: 5 });
    session = setValues(session, 0, 0, { weightKg: 50 });
    expect(session.exercises[0]?.sets.map((s) => s.weightKg)).toEqual([50, 50]);
  });

  it('keeps a later set that has a weight of its own', () => {
    let session = setValues(start(), 0, 1, { weightKg: 60 });
    session = setValues(session, 0, 0, { weightKg: 5 });
    session = setValues(session, 0, 0, { weightKg: 50 });
    expect(session.exercises[0]?.sets.map((s) => s.weightKg)).toEqual([50, 60]);
  });

  it('lets the sets it filled follow a weight that is deleted and typed again', () => {
    const typed = (session: Session, weightKg: number | null) =>
      setValues(session, 0, 0, { weightKg });
    let session = typed(start(), 60);
    for (const weightKg of [6, null, 7, 70]) {
      session = typed(session, weightKg);
    }
    expect(session.exercises[0]?.sets.map((s) => s.weightKg)).toEqual([70, 70]);
  });

  it('keeps a weight from last time while another one is typed', () => {
    let session = setValues(start(), 0, 0, { weightKg: 10 });
    session = setValues(session, 0, 1, { weightKg: 12 });
    for (const weightKg of [1, 12, 12.5]) {
      session = setValues(session, 0, 0, { weightKg });
    }
    expect(session.exercises[0]?.sets.map((s) => s.weightKg)).toEqual([12.5, 12]);
  });

  it('empties the sets it filled when the weight is cleared', () => {
    let session = setValues(start(), 0, 0, { weightKg: 60 });
    session = setValues(session, 0, 0, { weightKg: null });
    expect(session.exercises[0]?.sets.map((s) => s.weightKg)).toEqual([null, null]);
  });

  it('does not carry anything for a change of reps', () => {
    let session = setValues(start(), 0, 0, { weightKg: 60 });
    session = setValues(session, 0, 1, { weightKg: 70 });
    session = setValues(session, 0, 0, { reps: 8 });
    expect(session.exercises[0]?.sets.map((s) => s.weightKg)).toEqual([60, 70]);
  });

  it('adds sets up to as many as a log can keep', () => {
    let session = start();
    for (let added = 0; added < MAX_SETS; added++) {
      session = addSet(session, 0);
    }
    expect(session.exercises[0]?.sets).toHaveLength(MAX_SETS);
  });

  it('changes values and adds a set like the last one', () => {
    let session = setValues(start(), 0, 1, { weightKg: 82.5, reps: 6 });
    session = addSet(session, 0);
    expect(session.exercises[0]?.sets[2]).toEqual({
      weightKg: 82.5,
      reps: 6,
      seconds: null,
      meters: null,
      done: false,
    });
  });

  it('lengthens, shortens and ends the rest', () => {
    const session = toggleDoneUnchecked(start(), 0, 0, NOW);
    expect(changeRest(session, 15, NOW).rest?.endsAt).toBe(NOW + 105_000);
    expect(changeRest(session, -15, NOW).rest?.endsAt).toBe(NOW + 75_000);
    expect(changeRest(session, -90, NOW).rest).toBeNull();
  });
});

describe('a superset', () => {
  // Bench press 3 sets and row 2 sets in a superset resting 60 s after each round, then a plank.
  const SUPERSET = testWorkout(8, {
    exercises: [
      testExercise('bench', { sets: 3, restSeconds: 60, superset: 1 }),
      testExercise('row', { sets: 2, restSeconds: 60, superset: 1 }),
      testExercise('plank', { sets: 1, target: { seconds: 45, meters: null }, restSeconds: 0 }),
    ],
  });
  const begin = () => startSession('user-a', SUPERSET, {}, { now: NOW });

  it('opens the next exercise of the round with no rest, then rests after the round', () => {
    let session = toggleDoneUnchecked(begin(), 0, 0, NOW);
    expect(session).toMatchObject({ current: 1, rest: null });
    session = toggleDoneUnchecked(session, 1, 0, NOW + 30_000);
    expect(session).toMatchObject({ current: 0, rest: { endsAt: NOW + 90_000, seconds: 60 } });
    expect(supersetRound(session.exercises, [0, 1])).toEqual({ round: 2, rounds: 3 });
  });

  it('drops an exercise out of sets from the later rounds, then moves past the superset', () => {
    let session = begin();
    for (const [exercise, set] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ] as const) {
      session = toggleDoneUnchecked(session, exercise, set, NOW);
    }
    // The row is out of sets, so the third round is the bench press alone, with its rest.
    expect(session).toMatchObject({ current: 0 });
    expect(supersetRound(session.exercises, [0, 1])).toEqual({ round: 3, rounds: 3 });
    session = toggleDoneUnchecked(session, 0, 2, NOW + 60_000);
    expect(session).toMatchObject({ current: 2, rest: { seconds: 60 } });
  });

  it('opens the exercise a round still needs when another was ticked first', () => {
    const session = toggleDoneUnchecked(begin(), 1, 0, NOW);
    expect(session).toMatchObject({ current: 0, rest: null });
  });

  it('ends the rest when a set is unticked, as on its own', () => {
    const rested = toggleDoneUnchecked(toggleDoneUnchecked(begin(), 0, 0, NOW), 1, 0, NOW);
    expect(toggleDoneUnchecked(rested, 1, 0, NOW + 1000).rest).toBeNull();
  });

  it('logs each exercise with its superset, none as null', () => {
    const session = toggleDoneUnchecked(toggleDoneUnchecked(begin(), 0, 0, NOW), 2, 0, NOW);
    expect(toLog(session, NOW + 60_000, noLibrary).exercises.map((e) => e.superset)).toEqual([
      1,
      1,
      null,
    ]);
  });

  it('opens the exercise furthest behind after a round, so that it matches the round shown', () => {
    let session = begin();
    // The bench press ticked twice, its card opened again by hand, then the row once.
    for (const [exercise, set] of [
      [0, 0],
      [0, 1],
      [1, 0],
    ] as const) {
      session = toggleDoneUnchecked(session, exercise, set, NOW);
    }
    expect(session).toMatchObject({ current: 1, rest: { seconds: 60 } });
    expect(supersetRound(session.exercises, [0, 1])).toEqual({ round: 2, rounds: 3 });
  });

  it('has no round for an exercise on its own', () => {
    expect(supersetRound(begin().exercises, [2])).toBeNull();
  });
});

describe('markDone', () => {
  const lifted: SetKind = { fields: ['weightKg', 'reps'], timed: false, addedWeight: false };
  const bench = (session: Session) => session.exercises[0]?.sets[0];

  it('ticks and unticks a set as the phone’s tick does', () => {
    const weighed = setValues(start(), 0, 0, { weightKg: 60 }, NOW);
    const ticked = markDone(weighed, 0, 0, true, lifted, { at: NOW });
    expect(bench(ticked)).toMatchObject({ done: true, doneAt: NOW });
    expect(ticked.rest).toEqual({ endsAt: NOW + 90_000, seconds: 90 });
    const unticked = markDone(ticked, 0, 0, false, lifted, { at: NOW + 1000 });
    expect(bench(unticked)?.done).toBe(false);
    expect(unticked.rest).toBeNull();
  });

  it('leaves ended a rest the phone ended after a tick that arrives late', () => {
    const weighed = setValues(start(), 0, 0, { weightKg: 60 }, NOW);
    // Ticked on the watch at NOW; the plank's clock started on the phone 10 s later.
    const clocked = startClock(weighed, 1, 0, NOW + 10_000);
    const late = markDone(clocked, 0, 0, true, lifted, { at: NOW, now: NOW + 30_000 });
    expect(bench(late)?.done).toBe(true);
    expect(late.rest).toBeNull();
  });

  it('takes a change made on the phone as the latest, though its clock moved back', () => {
    jest.useFakeTimers({ now: NOW });
    try {
      // Ticked and typed a minute later, as the clock then said.
      let session = setValues(start(), 0, 0, { weightKg: 60 }, NOW + 60_000);
      session = markDone(session, 0, 0, true, lifted, { at: NOW + 60_000 });
      session = markDone(session, 0, 0, false, lifted);
      session = setValues(session, 0, 0, { weightKg: 65 });
      expect(bench(session)).toMatchObject({ done: false, weightKg: 65 });
    } finally {
      jest.useRealTimers();
    }
  });

  it('leaves open an exercise picked after a tick that arrives late', () => {
    let session = setValues(start(), 0, 0, { weightKg: 60 }, NOW);
    session = setValues(session, 0, 1, { weightKg: 60 }, NOW);
    session = markDone(session, 0, 0, true, lifted, { at: NOW + 1000 });
    session = openExercise(session, 2, NOW + 3000);
    // The bench's last set, ticked before the pick, which would open the plank after it.
    const late = markDone(session, 0, 1, true, lifted, { at: NOW + 2000 });
    expect(late.exercises[0]?.sets[1]?.done).toBe(true);
    expect(late.current).toBe(2);
  });

  it('starts the later sets with what a set logged off its target (#744)', () => {
    // Bench: two sets, both from the same target; the first is done at 50 kg × 20.
    let session = setValues(start(), 0, 0, { weightKg: 50, reps: 20 }, NOW);
    session = markDone(session, 0, 0, true, lifted, { at: NOW });
    expect(session.exercises[0]?.sets[1]).toMatchObject({ weightKg: 50, reps: 20, done: false });
    // Still suggestions, shown faintly, which a later change of the first set's weight follows.
    expect(session.exercises[0]?.sets[1]?.valuesAt).toBeUndefined();
    expect(session.exercises[0]?.sets[1]?.carried).toBe(true);
  });

  it('hands on also what was typed on the watch, a set ticked untouched nothing', () => {
    const watchTicked = markDone(
      setValues(start(), 0, 0, { weightKg: 60, reps: 6 }, NOW - 1000),
      0,
      0,
      true,
      lifted,
      { at: NOW },
    );
    expect(watchTicked.exercises[0]?.sets[1]?.reps).toBe(6);

    const weighed = setValues(start(), 0, 1, { weightKg: 70 }, NOW);
    const untouched = { ...weighed };
    untouched.exercises = weighed.exercises.map((item, i) =>
      i === 0
        ? { ...item, sets: item.sets.map((set, j) => (j === 0 ? { ...set, weightKg: 60 } : set)) }
        : item,
    );
    const onTarget = markDone(untouched, 0, 0, true, lifted, { at: NOW });
    expect(onTarget.exercises[0]?.sets[1]).toMatchObject({ weightKg: 70 });
  });

  it('leaves what a newer set handed on when an older tick arrives late', () => {
    const three = testWorkout(9, {
      type: 'push',
      exercises: [testExercise('bench', { sets: 3, restSeconds: 90 })],
    });
    let session = startSession('user-a', three, {}, { now: NOW });
    session = setValues(session, 0, 0, { weightKg: 40, reps: 20 }, NOW);
    session = setValues(session, 0, 1, { weightKg: 50, reps: 15 }, NOW + 2000);
    session = markDone(session, 0, 1, true, lifted, { at: NOW + 2000 });
    // The first set's tick, made on the watch at NOW, arrives now.
    session = markDone(session, 0, 0, true, lifted, { at: NOW });
    expect(session.exercises[0]?.sets[2]).toMatchObject({ weightKg: 50, reps: 15 });
  });

  it('hands on a done set’s values again when it is corrected', () => {
    let session = setValues(start(), 0, 0, { weightKg: 50, reps: 20 }, NOW);
    session = markDone(session, 0, 0, true, lifted, { at: NOW });
    session = setValues(session, 0, 0, { reps: 12 }, NOW + 1000);
    expect(session.exercises[0]?.sets[1]).toMatchObject({ weightKg: 50, reps: 12 });
  });

  it('never overwrites a value typed into a later set, nor a set already done', () => {
    let session = setValues(start(), 0, 1, { weightKg: 70 }, NOW);
    session = setValues(session, 0, 0, { weightKg: 50, reps: 20 }, NOW);
    session = markDone(session, 0, 0, true, lifted, { at: NOW + 1000 });
    // The weight typed stays; the reps, not typed, follow.
    expect(session.exercises[0]?.sets[1]).toMatchObject({ weightKg: 70, reps: 20 });
  });

  it('makes the time of a set stopped on the phone the later sets’ target time', () => {
    const timed = testWorkout(8, {
      type: 'push',
      exercises: [testExercise('plank', { sets: 3, target: { seconds: 45, meters: null } })],
    });
    let session = startClock(startSession('user-a', timed, {}, { now: NOW }), 0, 0, NOW);
    session = stopClock(session, NOW + 38_000);
    expect(session.exercises[0]?.sets[1]?.targetSeconds).toBe(38);
    expect(session.exercises[0]?.sets[2]?.targetSeconds).toBe(38);
  });

  it('makes a timed set’s time the later sets’ target time', () => {
    const timed = testWorkout(8, {
      type: 'push',
      exercises: [testExercise('plank', { sets: 3, target: { seconds: 45, meters: null } })],
    });
    let session = startSession('user-a', timed, {}, { now: NOW });
    session = startClock(session, 0, 0, NOW);
    const held: SetKind = { fields: ['seconds'], timed: true, addedWeight: false };
    session = markDone(session, 0, 0, true, held, { at: NOW + 38_000 });
    expect(session.exercises[0]?.sets[0]).toMatchObject({ seconds: 38, done: true });
    expect(session.exercises[0]?.sets[1]?.targetSeconds).toBe(38);
    expect(session.exercises[0]?.sets[2]?.targetSeconds).toBe(38);
  });

  it('ticks no set without what it needs, and leaves one already so', () => {
    const session = start();
    expect(markDone(session, 0, 0, true, lifted, { at: NOW })).toBe(session);
    expect(markDone(session, 0, 0, false, lifted, { at: NOW })).toBe(session);
  });
});

describe('openExercise', () => {
  it('opens the exercise picked, and none the workout does not have', () => {
    const opened = openExercise(start(), 2, NOW + 1000);
    expect(opened).toMatchObject({ current: 2, currentChangedAt: NOW + 1000 });
    expect(openExercise(opened, 3, NOW + 2000)).toBe(opened);
  });

  it('leaves the open exercise to a later pick, or a set ticked later', () => {
    const opened = openExercise(start(), 2, NOW + 2000);
    // A pick that waited, as on the watch with the phone out of reach.
    expect(openExercise(opened, 1, NOW + 1000)).toBe(opened);
    const weighed = setValues(start(), 0, 0, { weightKg: 60 }, NOW);
    const lifted: SetKind = { fields: ['weightKg', 'reps'], timed: false, addedWeight: false };
    const ticked = markDone(weighed, 0, 0, true, lifted, { at: NOW + 2000 });
    expect(openExercise(ticked, 1, NOW + 1000).current).toBe(0);
  });

  it('takes a pick on the phone as the latest, though its clock moved back', () => {
    jest.useFakeTimers({ now: NOW });
    try {
      const opened = openExercise(start(), 2, NOW + 60_000);
      expect(openExercise(opened, 1).current).toBe(1);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('the clock of a timed set', () => {
  it('counts up past the target time and logs the time it ran', () => {
    let session = startClock(start(), 1, 0, NOW);
    expect(session.clock).toEqual({ exercise: 1, set: 0, startedAt: NOW });
    expect(clockSeconds(session.clock!, NOW + 13_000)).toBe(13);
    expect(clockSeconds(session.clock!, NOW - 400)).toBe(0);
    session = stopClock(session, NOW + 52_700);
    expect(session.clock).toBeNull();
    expect(session.exercises[1]?.sets[0]).toMatchObject({ seconds: 52, done: true });
  });

  it('logs at most a day, the most a set can hold', () => {
    const session = stopClock(startClock(start(), 1, 0, NOW), NOW + 30 * 3600_000);
    expect(session.exercises[1]?.sets[0]).toMatchObject({ seconds: 86_400 });
  });

  it('keeps the distance of a set it times', () => {
    let session = startClock(start(), 2, 0, NOW);
    session = stopClock(session, NOW + 490_000);
    expect(session.exercises[2]?.sets[0]).toMatchObject({ meters: 2000, seconds: 490, done: true });
  });
});

describe('a workout left open', () => {
  it('ends at its last done set, at most a workout length after the start', () => {
    let session = toggleDoneUnchecked(start(), 0, 0, NOW + 10 * 60_000);
    session = toggleDoneUnchecked(session, 0, 1, NOW + 20 * 60_000);
    expect(lastActivity(session)).toBe(NOW + 20 * 60_000);
    expect(lastActivity(start())).toBe(NOW);
    expect(lastActivity(toggleDoneUnchecked(start(), 0, 0, NOW + 13 * 3600_000))).toBe(
      NOW + MAX_WORKOUT_MS,
    );
    // Undone sets do not count.
    expect(lastActivity(toggleDoneUnchecked(session, 0, 1, NOW + 30 * 60_000))).toBe(
      NOW + 10 * 60_000,
    );
  });

  it('is left open once it has run longer than a workout can be', () => {
    expect(isLeftOpen(start(), NOW + MAX_WORKOUT_MS)).toBe(false);
    expect(isLeftOpen(start(), NOW + MAX_WORKOUT_MS + 1)).toBe(true);
  });
});

describe('finishing', () => {
  it('sends the id the workout got when it started, a new one for each workout', () => {
    const first = start();
    expect(toLog(first, NOW + 60_000, noLibrary).clientId).toBe(first.id);
    // The device's day it started on, which the streak counts it for.
    expect(toLog(first, NOW + 60_000, noLibrary).startedOn).toBe(toIsoDate(new Date(NOW)));
    expect(first.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(start().id).not.toBe(first.id);
  });

  it('sends only the values an exercise records, as a carry with a time from before', () => {
    const carry = testWorkout(9, {
      exercises: [testExercise('drag', { sets: 1, target: { seconds: null, meters: 50 } })],
    });
    const session = toggleDoneUnchecked(
      setValues(startSession('user-a', carry, {}, { now: NOW }), 0, 0, { seconds: 37, meters: 50 }),
      0,
      0,
      NOW + 10_000,
    );
    const metricsOf = () => ['weight', 'distance'] as LibraryExercise['metrics'];
    expect(toLog(session, NOW + 60_000, metricsOf).exercises[0]?.sets[0]).toMatchObject({
      seconds: null,
      meters: 50,
    });
    // Without its metrics, as the library loads, every value goes.
    expect(toLog(session, NOW + 60_000, noLibrary).exercises[0]?.sets[0]).toMatchObject({
      seconds: 37,
    });
  });

  it('sends the planned day the workout counts for, only when it moves', () => {
    const move = { from: '2026-10-19', to: '2026-10-21' };
    expect(
      toLog(startSession('user-a', PUSH, {}, { now: NOW, move }), NOW + 60_000, noLibrary).move,
    ).toEqual(move);
    expect(toLog(start(), NOW + 60_000, noLibrary)).not.toHaveProperty('move');
  });

  it('counts what was planned at the start, not the sets added on the way', () => {
    const session = addSet(start(), 0);
    expect(toLog(session, NOW + 60_000, noLibrary)).toMatchObject({
      plannedExercises: 3,
      plannedSets: 4,
    });
  });

  it('logs only the sets that were done, and adds them up', () => {
    let session: Session = toggleDoneUnchecked(start(), 0, 0, NOW);
    session = setValues(session, 0, 0, { weightKg: 80, reps: 8 });
    expect(toLog(session, NOW + 3_600_000, noLibrary)).toEqual({
      clientId: session.id,
      workoutId: 7,
      plannedExercises: 3,
      plannedSets: 4,
      startedAt: new Date(NOW).toISOString(),
      startedOn: toIsoDate(new Date(NOW)),
      finishedAt: new Date(NOW + 3_600_000).toISOString(),
      exercises: [
        {
          exerciseId: 'bench',
          superset: null,
          sets: [
            {
              weightKg: 80,
              reps: 8,
              seconds: null,
              meters: null,
              doneAt: new Date(NOW).toISOString(),
            },
          ],
        },
        { exerciseId: 'plank', superset: null, sets: [] },
        { exerciseId: 'rowing', superset: null, sets: [] },
      ],
    });
    expect(sessionTotals(session)).toEqual({ done: 1, planned: 4, kilograms: 640 });
  });

  it('changes the stored session', () => {
    start();
    updateSession((session) => toggleDoneUnchecked(session, 0, 0, NOW));
    resetSessionStore();
    const stored = JSON.parse(Storage.getItemSync('session.current') ?? '{}') as {
      session: Session;
    };
    expect(stored.session.exercises[0]?.sets[0]?.done).toBe(true);
  });
});

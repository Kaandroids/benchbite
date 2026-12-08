import type { LoggedSet } from '@/history/history';

import { exerciseHeartRates, exerciseLanes, setBands } from './set-bands';

const STARTED = new Date('2026-12-07T17:00:00Z');

function set(exercisePosition: number, doneAt: string | null, seconds: number | null = null) {
  return {
    exercisePosition,
    exerciseId: `exercise-${exercisePosition}`,
    weightKg: 80,
    reps: seconds === null ? 8 : null,
    seconds,
    meters: null,
    doneAt: doneAt ? new Date(doneAt) : null,
  } satisfies LoggedSet;
}

describe('setBands', () => {
  it('ends each set when it was ticked and starts it 45 seconds before', () => {
    const bands = setBands(
      [set(0, '2026-12-07T17:05:00Z'), set(0, '2026-12-07T17:08:00Z')],
      STARTED,
    );

    expect(bands.map(({ number, start, end }) => ({ number, start, end }))).toEqual([
      { number: 1, start: 255, end: 300 },
      { number: 2, start: 435, end: 480 },
    ]);
  });

  it('draws a timed set for its own time', () => {
    const [band] = setBands([set(0, '2026-12-07T17:05:00Z', 90)], STARTED);

    expect(band).toMatchObject({ start: 210, end: 300 });
  });

  it('never starts a set before the one before it ended', () => {
    const bands = setBands(
      [set(0, '2026-12-07T17:05:00Z'), set(1, '2026-12-07T17:05:20Z')],
      STARTED,
    );

    expect(bands[1]).toMatchObject({ start: 300, end: 320 });
  });

  it('leaves out a set without a time, keeping the numbers of the others', () => {
    const bands = setBands(
      [set(0, null), set(0, '2026-12-07T17:05:00Z'), set(1, '2026-12-07T17:08:00Z')],
      STARTED,
    );

    expect(bands.map(({ set, number }) => [set.exercisePosition, number])).toEqual([
      [0, 2],
      [1, 1],
    ]);
  });
});

describe('exerciseLanes', () => {
  it('spans each exercise from its first set to its last', () => {
    const lanes = exerciseLanes(
      setBands(
        [
          set(0, '2026-12-07T17:05:00Z'),
          set(0, '2026-12-07T17:08:00Z'),
          set(1, '2026-12-07T17:12:00Z'),
        ],
        STARTED,
      ),
    );

    expect(lanes).toEqual([
      { exercisePosition: 0, exerciseId: 'exercise-0', start: 255, end: 480 },
      { exercisePosition: 1, exerciseId: 'exercise-1', start: 675, end: 720 },
    ]);
  });
});

describe('exerciseLanes in a superset', () => {
  it('gives each run of sets its own span, so that exercises taking turns never overlap', () => {
    const lanes = exerciseLanes(
      setBands(
        [
          set(0, '2026-12-07T17:05:00Z'),
          set(1, '2026-12-07T17:06:30Z'),
          set(0, '2026-12-07T17:08:00Z'),
          set(1, '2026-12-07T17:09:30Z'),
        ],
        STARTED,
      ),
    );

    expect(lanes.map(({ exercisePosition, start, end }) => [exercisePosition, start, end])).toEqual(
      [
        [0, 255, 300],
        [1, 345, 390],
        [0, 435, 480],
        [1, 525, 570],
      ],
    );
  });
});

describe('exerciseHeartRates', () => {
  it('counts from the first set to a minute after the last, once for each exercise', () => {
    // 100 at rest, 150 in the minute from 17:04.
    const samples = Array.from({ length: 61 }, (_, index) =>
      index >= 24 && index < 30 ? 150 : 100,
    );
    const rates = exerciseHeartRates(
      samples,
      setBands(
        [
          set(0, '2026-12-07T17:04:30Z'),
          set(1, '2026-12-07T17:08:00Z'),
          set(0, '2026-12-07T17:09:00Z'),
        ],
        STARTED,
      ),
    );

    expect(rates).toEqual([
      // From 17:03:45 to 17:10:00, the end of the samples: 6 of 150 and 32 of 100.
      { exercisePosition: 0, exerciseId: 'exercise-0', sets: 2, average: 108, highest: 150 },
      { exercisePosition: 1, exerciseId: 'exercise-1', sets: 1, average: 100, highest: 100 },
    ]);
  });

  it('has no figures for an exercise without a sample in its time', () => {
    const [rate] = exerciseHeartRates(
      [null, null],
      setBands([set(0, '2026-12-07T17:00:10Z')], STARTED),
    );

    expect(rate).toMatchObject({ average: null, highest: null });
  });
});

it('gives sets ticked in the same second spans of their own', () => {
  const lanes = exerciseLanes(
    setBands(
      [
        set(0, '2026-12-07T17:05:00Z'),
        set(1, '2026-12-07T17:05:00Z'),
        set(0, '2026-12-07T17:05:00Z'),
      ],
      STARTED,
    ),
  );

  // The chart keys them by their place, as two of them start at 300.
  expect(lanes.map(({ exercisePosition, start }) => [exercisePosition, start])).toEqual([
    [0, 255],
    [1, 300],
    [0, 300],
  ]);
});

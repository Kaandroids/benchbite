import type { LoggedSet } from '@/history/history';

import { exerciseLanes, setBands } from './set-bands';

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

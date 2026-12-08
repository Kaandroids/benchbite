import type { LoggedSet } from '@/history/history';

import { exerciseHeartRates } from './exercise-heart-rates';
import { setBands } from './set-bands';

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

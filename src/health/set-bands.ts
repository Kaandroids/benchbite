import type { LoggedSet } from '@/history/history';

/** How long a set without a time of its own is drawn, ending when it was ticked. */
export const SET_SECONDS = 45;

/** A set on the heart rate chart, in seconds from the workout's start. */
export type SetBand = {
  set: LoggedSet;
  /** Its number in its exercise, from 1. */
  number: number;
  start: number;
  end: number;
};

/**
 * A run of back-to-back sets of one exercise on the heart rate chart, from the start of its first set
 * to the end of its last.
 */
export type ExerciseLane = {
  exercisePosition: number;
  exerciseId: string;
  start: number;
  end: number;
};

/**
 * Where the sets of a finished workout fall on its heart rate chart. Only when a set was ticked is
 * kept (ADR 0104), so each ends then and starts its own time before, a timed set's or 45 seconds,
 * but never before the set before it ended. A set without a time is left out, keeping its number.
 */
export function setBands(sets: readonly LoggedSet[], startedAt: Date): SetBand[] {
  const numbered = sets.map((set, index) => ({
    set,
    number: sets
      .slice(0, index + 1)
      .filter((other) => other.exercisePosition === set.exercisePosition).length,
  }));
  const timed = numbered
    .filter(({ set }) => set.doneAt !== null)
    .map(({ set, number }) => ({
      set,
      number,
      end: Math.max(0, (set.doneAt!.getTime() - startedAt.getTime()) / 1000),
    }))
    .sort((a, b) => a.end - b.end);
  let previousEnd = 0;
  return timed.map(({ set, number, end }) => {
    const start = Math.max(previousEnd, end - (set.seconds ?? SET_SECONDS));
    previousEnd = end;
    return { set, number, start, end };
  });
}

/**
 * The exercises' spans on the chart, one for each run of back-to-back sets of an exercise, so that
 * exercises taking turns, as in a superset, never cover each other.
 */
export function exerciseLanes(bands: readonly SetBand[]): ExerciseLane[] {
  const lanes: ExerciseLane[] = [];
  for (const { set, start, end } of bands) {
    const last = lanes[lanes.length - 1];
    if (last && last.exercisePosition === set.exercisePosition) {
      last.end = end;
    } else {
      lanes.push({
        exercisePosition: set.exercisePosition,
        exerciseId: set.exerciseId,
        start,
        end,
      });
    }
  }
  return lanes;
}

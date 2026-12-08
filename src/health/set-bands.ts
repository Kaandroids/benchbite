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

/** An exercise on the heart rate chart, from the start of its first set to the end of its last. */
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

/** Each exercise's span on the chart, from its bands, in the order the exercises were begun. */
export function exerciseLanes(bands: readonly SetBand[]): ExerciseLane[] {
  const lanes = new Map<number, ExerciseLane>();
  for (const { set, start, end } of bands) {
    const lane = lanes.get(set.exercisePosition);
    if (lane) {
      lane.start = Math.min(lane.start, start);
      lane.end = Math.max(lane.end, end);
    } else {
      lanes.set(set.exercisePosition, {
        exercisePosition: set.exercisePosition,
        exerciseId: set.exerciseId,
        start,
        end,
      });
    }
  }
  return [...lanes.values()].sort((a, b) => a.start - b.start);
}

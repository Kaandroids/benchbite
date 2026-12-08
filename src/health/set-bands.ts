import type { LoggedSet } from '@/history/history';

import { SAMPLE_SECONDS } from './samples';

/** How long a set without a time of its own is drawn, ending when it was ticked. */
export const SET_SECONDS = 45;
/** How long after an exercise's last set its heart rate still counts as the exercise's. */
export const AFTER_EXERCISE_SECONDS = 60;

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

/** An exercise's heart rate over a workout, null without a sample in its time. */
export type ExerciseHeartRate = {
  exercisePosition: number;
  exerciseId: string;
  sets: number;
  average: number | null;
  highest: number | null;
};

/**
 * Each exercise's average and highest heart rate, from the start of its first set to a minute after
 * its last, so that the rise that follows a set counts with it; in the order the exercises began.
 */
export function exerciseHeartRates(
  samples: readonly (number | null)[],
  bands: readonly SetBand[],
): ExerciseHeartRate[] {
  const spans = new Map<number, { exerciseId: string; start: number; end: number; sets: number }>();
  for (const { set, start, end } of bands) {
    const span = spans.get(set.exercisePosition);
    if (span) {
      span.end = Math.max(span.end, end);
      span.sets += 1;
    } else {
      spans.set(set.exercisePosition, { exerciseId: set.exerciseId, start, end, sets: 1 });
    }
  }
  return [...spans.entries()]
    .sort(([, a], [, b]) => a.start - b.start)
    .map(([exercisePosition, { exerciseId, start, end, sets }]) => {
      const inSpan = samples.filter(
        (sample, index): sample is number =>
          sample !== null &&
          index * SAMPLE_SECONDS >= start &&
          index * SAMPLE_SECONDS <= end + AFTER_EXERCISE_SECONDS,
      );
      return {
        exercisePosition,
        exerciseId,
        sets,
        average: inSpan.length
          ? Math.round(inSpan.reduce((sum, bpm) => sum + bpm, 0) / inSpan.length)
          : null,
        highest: inSpan.length ? Math.round(Math.max(...inSpan)) : null,
      };
    });
}

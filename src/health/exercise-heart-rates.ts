import { SAMPLE_SECONDS } from '@shared/heart_rate';
import type { SetBand } from './set-bands';

/** How long after an exercise's last set its heart rate still counts as the exercise's. */
const AFTER_EXERCISE_SECONDS = 60;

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

import { SAMPLE_SECONDS } from './samples';

/** Where each zone starts, as a share of the highest heart rate: zone 1 from 50 %, zone 5 from 90 %. */
export const ZONE_STARTS = [0.5, 0.6, 0.7, 0.8, 0.9] as const;

/** The number of a zone, from 1 to 5. */
export type ZoneNumber = 1 | 2 | 3 | 4 | 5;

/** One zone of a workout: its beats a minute, its last one null for zone 5, and its time in it. */
export type Zone = { zone: ZoneNumber; from: number; to: number | null; seconds: number };

/** The highest heart rate estimated from the age, by Tanaka et al. (2001). */
export function estimatedMaxHeartRate(age: number): number {
  return Math.round(208 - 0.7 * age);
}

/** The highest heart rate, and whether a workout measured it rather than the age estimating it. */
export type MaxHeartRate = { bpm: number; measured: boolean };

/**
 * The highest heart rate the zones are counted from: the estimate from the age, or the highest a
 * workout measured once one went above it, as no estimate fits every heart.
 */
export function maxHeartRate(age: number, highestMeasured: number | null): MaxHeartRate {
  const estimate = estimatedMaxHeartRate(age);
  return highestMeasured !== null && highestMeasured > estimate
    ? { bpm: Math.round(highestMeasured), measured: true }
    : { bpm: estimate, measured: false };
}

/** The five zones of a highest heart rate, from zone 5 down, each with the time spent in it. */
export function heartRateZones(samples: readonly (number | null)[], max: number): Zone[] {
  const starts = ZONE_STARTS.map((share) => Math.round(share * max));
  const seconds = [0, 0, 0, 0, 0];
  for (const sample of samples) {
    if (sample === null) continue;
    // A sample below zone 1 counts in none.
    for (let index = starts.length - 1; index >= 0; index--) {
      if (sample >= starts[index]!) {
        seconds[index]! += SAMPLE_SECONDS;
        break;
      }
    }
  }
  return starts
    .map((from, index) => ({
      zone: (index + 1) as ZoneNumber,
      from,
      to: index < starts.length - 1 ? starts[index + 1]! - 1 : null,
      seconds: seconds[index]!,
    }))
    .reverse();
}

// Body fat estimated from the body's measurements, shared with the app, so that the app, Bite and
// the connector give the same figure (#916, ADR 0222).
// This file imports nothing, so that the app can bundle it.

export type Sex = 'female' | 'male' | 'unspecified';

/** The body fat the database keeps, in percent: an estimate outside it is not given. */
export const BODY_FAT_RANGE = { min: 2, max: 75 } as const;

/**
 * Body fat in percent from the circumferences and the height, in centimetres, by the U.S. Navy
 * method (Hodgdon and Beckett, 1984), in its metric form: from waist and neck for men, and from
 * waist, hips and neck for women. Null without the sex, or the measurements it needs, or when the
 * figures give no likely body fat, such as a neck as wide as the waist.
 */
export function navyBodyFat(input: {
  sex: Sex;
  heightCm: number;
  waistCm: number | null;
  neckCm: number | null;
  hipsCm: number | null;
}): number | null {
  const { sex, heightCm, waistCm, neckCm, hipsCm } = input;
  if (waistCm === null || neckCm === null || sex === 'unspecified') {
    return null;
  }
  let percent: number;
  if (sex === 'male') {
    const girth = waistCm - neckCm;
    if (girth <= 0) {
      return null;
    }
    percent = 495 / (1.0324 - 0.19077 * Math.log10(girth) + 0.15456 * Math.log10(heightCm)) - 450;
  } else {
    if (hipsCm === null) {
      return null;
    }
    const girth = waistCm + hipsCm - neckCm;
    if (girth <= 0) {
      return null;
    }
    percent = 495 / (1.29579 - 0.35004 * Math.log10(girth) + 0.221 * Math.log10(heightCm)) - 450;
  }
  const rounded = Math.round(percent * 10) / 10;
  return Number.isFinite(rounded) && rounded >= BODY_FAT_RANGE.min && rounded <= BODY_FAT_RANGE.max
    ? rounded
    : null;
}

export type MeasurementKind =
  'waist' | 'hips' | 'chest' | 'neck' | 'upper_arm' | 'thigh' | 'calf' | 'body_fat';

/** A measurement as kept: its kind, its day (YYYY-MM-DD) and its value in cm or percent. */
export type Measurement = { kind: MeasurementKind; measuredOn: string; value: number };

/** A day's body fat: the one the user entered, or else the one estimated that day. */
export type BodyFatDay = { measuredOn: string; value: number; estimated: boolean };

/**
 * Each day's body fat, oldest first, from measurements in any order: the value entered that day,
 * else, on a day the waist, neck or hips were measured, the estimate from the latest of each up to
 * that day. A day with nothing to estimate from is left out.
 */
export function bodyFatDays(
  measurements: readonly Measurement[],
  person: { sex: Sex; heightCm: number },
): BodyFatDay[] {
  const sorted = [...measurements].sort((a, b) => a.measuredOn.localeCompare(b.measuredOn));
  const latest: { waist: number | null; neck: number | null; hips: number | null } = {
    waist: null,
    neck: null,
    hips: null,
  };
  const days = new Map<string, BodyFatDay>();
  for (const { kind, measuredOn, value } of sorted) {
    if (kind === 'body_fat') {
      days.set(measuredOn, { measuredOn, value, estimated: false });
      continue;
    }
    if (kind !== 'waist' && kind !== 'neck' && kind !== 'hips') {
      continue;
    }
    latest[kind] = value;
    // A value entered that day wins, whichever of the two comes first.
    if (days.get(measuredOn)?.estimated === false) {
      continue;
    }
    const estimate = navyBodyFat({
      ...person,
      waistCm: latest.waist,
      neckCm: latest.neck,
      hipsCm: latest.hips,
    });
    if (estimate === null) {
      days.delete(measuredOn);
    } else {
      days.set(measuredOn, { measuredOn, value: estimate, estimated: true });
    }
  }
  return [...days.values()].sort((a, b) => a.measuredOn.localeCompare(b.measuredOn));
}

import { lengthToCm, type LengthUnit } from '@/i18n/units';

import { MEASUREMENT_RANGE, type MeasurementKind } from './measurements';

/** A value typed for a kind, in its unit, as kept: centimetres or percent; null when out of range. */
export function keptValue(kind: MeasurementKind, typed: number, length: LengthUnit): number | null {
  if (kind === 'body_fat') {
    const { min, max } = MEASUREMENT_RANGE.bodyFat;
    return typed >= min && typed <= max ? Math.round(typed * 10) / 10 : null;
  }
  const cm = lengthToCm(length, typed);
  const { min, max } = MEASUREMENT_RANGE.length;
  return cm >= min && cm <= max ? cm : null;
}

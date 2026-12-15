import { lengthIn, lengthUnitOf, useNumberFormat, type LengthUnit } from '@/i18n/units';
import { useHeightUnit } from '@/profile/units';

import type { MeasurementKind } from './measurements';

/** The unit a kind is shown in: percent for body fat, else the length unit. */
export const unitOf = (kind: MeasurementKind, length: LengthUnit) =>
  kind === 'body_fat' ? '%' : length;

/** A kept value, in centimetres or percent, in the unit it is shown in. */
export const shownValue = (kind: MeasurementKind, length: LengthUnit, value: number) =>
  kind === 'body_fat' ? value : lengthIn(length, value);

/**
 * The unit of lengths the user sees, which follows the unit of height, and the formats of a value
 * kept in centimetres or percent: with its unit, as "82.5 cm", or only the number.
 */
export function useMeasurementFormat() {
  const heightUnit = useHeightUnit();
  const { format } = useNumberFormat();
  const length = lengthUnitOf(heightUnit.data ?? 'cm');
  const number = (kind: MeasurementKind, value: number) =>
    format(shownValue(kind, length, value), { maximumFractionDigits: 1 });
  return {
    length,
    number,
    withUnit: (kind: MeasurementKind, value: number) =>
      `${number(kind, value)} ${unitOf(kind, length)}`,
  };
}

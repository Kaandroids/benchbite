import { getLocales } from 'expo-localization';
import { useTranslation } from 'react-i18next';

import {
  CM_PER_INCH,
  heightToFeetAndInches,
  type HeightUnit,
  KG_PER_LB,
  toHundredth,
  toTenth,
  weightInUnit,
  weightToKg,
  type WeightUnit,
} from '@shared/units';

export { heightToFeetAndInches, toHundredth, toTenth, weightInUnit, weightToKg };
export type { HeightUnit, WeightUnit };

export type Units = { weight: WeightUnit; height: HeightUnit };

/**
 * The units most people in the device's region expect. The United Kingdom gives height in feet
 * and inches but weight mostly in kilograms (or stones, which Benchbite does not support).
 */
export function defaultUnits(): Units {
  switch (getLocales()[0]?.measurementSystem) {
    case 'us':
      return { weight: 'lb', height: 'ft' };
    case 'uk':
      return { weight: 'kg', height: 'ft' };
    default:
      return { weight: 'kg', height: 'cm' };
  }
}

/** A weight in kilograms, shown in the given unit with one decimal. */
export function weightIn(unit: WeightUnit, kg: number): number {
  return toTenth(weightInUnit(unit, kg));
}

/** A weekly pace in kilograms, in the given unit with two decimals, as paces are small. */
export function paceIn(unit: WeightUnit, kg: number): number {
  return toHundredth(weightInUnit(unit, kg));
}

/** A weekly pace given in the unit, in kilograms with two decimals. */
export function paceToKg(unit: WeightUnit, value: number): number {
  return toHundredth(unit === 'kg' ? value : value * KG_PER_LB);
}

/**
 * The unit of the body's measurements, which follows the unit of height (#916): inches for those
 * who give their height in feet and inches.
 */
export type LengthUnit = 'cm' | 'in';

export const lengthUnitOf = (height: HeightUnit): LengthUnit => (height === 'ft' ? 'in' : 'cm');

/** A length in centimetres, in the given unit with one decimal. */
export function lengthIn(unit: LengthUnit, cm: number): number {
  return toTenth(unit === 'cm' ? cm : cm / CM_PER_INCH);
}

/** A length given in the unit, in centimetres with the one decimal they are stored with. */
export function lengthToCm(unit: LengthUnit, value: number): number {
  return toTenth(unit === 'cm' ? value : value * CM_PER_INCH);
}

/** A height in feet and inches, in centimetres with one decimal. */
export function feetAndInchesToCm(feet: number, inches: number): number {
  return toTenth((feet * 12 + inches) * CM_PER_INCH);
}

/**
 * Formats numbers for the app language, for example 72.5 in English and 72,5 in German and
 * Turkish. It follows the app language rather than the device region, so that numbers match
 * the text around them.
 */
export function useNumberFormat() {
  const { i18n } = useTranslation();
  const language = i18n.language;
  const format = (value: number, options?: Intl.NumberFormatOptions) =>
    new Intl.NumberFormat(language, options).format(value);
  const decimalSeparator = format(1.5).charAt(1);
  return { format, decimalSeparator };
}

/** Millilitres as litres, with up to two decimals: 1250 as "1.25". */
export function useLitersFormat() {
  const { format } = useNumberFormat();
  return (ml: number) => format(ml / 1000, { maximumFractionDigits: 2 });
}

/** Formats a weight in kilograms as a number in the unit, with at most one decimal. */
export function useWeightFormat() {
  const { format } = useNumberFormat();
  return (kg: number, unit: WeightUnit) => format(weightIn(unit, kg), { maximumFractionDigits: 1 });
}

/** Formats a weight in kilograms in the unit, with the unit after it, such as "75 kg". */
export function useWeightLabel() {
  const weight = useWeightFormat();
  return (kg: number, unit: WeightUnit) => `${weight(kg, unit)} ${unit}`;
}

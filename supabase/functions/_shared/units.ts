// The units of weight and height and their conversions, shared with the app, so that Bite is
// given each figure as the app shows it (ADR 0188, ADR 0191).
// This file imports nothing, so that the app can bundle it.

export type WeightUnit = 'kg' | 'lb';
export type HeightUnit = 'cm' | 'ft';
/** The unit of the body's measurements, inches for heights in feet and inches (ADR 0222). */
export type LengthUnit = 'cm' | 'in';

export const KG_PER_LB = 0.45359237;
export const CM_PER_INCH = 2.54;

/** Rounds to one decimal, the precision weights and heights are stored with. */
export const toTenth = (value: number) => Math.round(value * 10) / 10;

export const toHundredth = (value: number) => Math.round(value * 100) / 100;

/** A weight in kilograms in the given unit, unrounded: the caller rounds it as it shows it. */
export function weightInUnit(unit: WeightUnit, kg: number): number {
  return unit === 'kg' ? kg : kg / KG_PER_LB;
}

/**
 * A weight given in the unit, in kilograms: with one decimal from kilograms, and with two from
 * pounds. A tenth of a kilogram is more than two tenths of a pound, so rounding pounds to it would
 * make some of the pounds shown impossible to choose. The database stores one decimal, which can
 * show a pound value up to a tenth off there.
 */
export function weightToKg(unit: WeightUnit, value: number): number {
  return unit === 'kg' ? toTenth(value) : toHundredth(value * KG_PER_LB);
}

/** A height in centimetres as whole feet and inches. */
export function heightToFeetAndInches(cm: number): { feet: number; inches: number } {
  const totalInches = Math.round(cm / CM_PER_INCH);
  return { feet: Math.floor(totalInches / 12), inches: totalInches % 12 };
}

/** A body weight given in the unit, in kilograms to the tenth log_weight() keeps, rounded once. */
export const bodyWeightToKg = (unit: WeightUnit, weight: number) =>
  toTenth(unit === 'lb' ? weight * KG_PER_LB : weight);

export const lengthUnitOf = (height: HeightUnit): LengthUnit => (height === 'ft' ? 'in' : 'cm');

/** A length in centimetres, in the given unit with one decimal. */
export function lengthIn(unit: LengthUnit, cm: number): number {
  return toTenth(unit === 'cm' ? cm : cm / CM_PER_INCH);
}

/** A length given in the unit, in centimetres with the one decimal they are stored with. */
export function lengthToCm(unit: LengthUnit, value: number): number {
  return toTenth(unit === 'cm' ? value : value * CM_PER_INCH);
}

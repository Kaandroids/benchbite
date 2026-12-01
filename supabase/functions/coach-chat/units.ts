// The user's units, in which Bite is given every weight and height (#794, ADR 0191), so that it
// never converts one itself: the body's in the profile's units, a workout's in the unit the app
// shows workouts in.

export type WeightUnit = 'kg' | 'lb';
export type HeightUnit = 'cm' | 'ft';

const KG_PER_LB = 0.45359237;
const CM_PER_INCH = 2.54;

/** A weight in kilograms in the unit, to `decimals` (one by default), unrounded beyond them. */
export function weightIn(unit: WeightUnit, kg: number, decimals = 1): number {
  const factor = 10 ** decimals;
  return Math.round((unit === 'kg' ? kg : kg / KG_PER_LB) * factor) / factor;
}

/** A weight in kilograms as Bite reads it, "80 kg" or "176.4 lb". */
export function weightText(unit: WeightUnit, kg: number, decimals = 1): string {
  return `${weightIn(unit, kg, decimals)} ${unit}`;
}

/** A height in centimetres as Bite reads it, "180 cm" or "5 ft 11 in". */
export function heightText(unit: HeightUnit, cm: number): string {
  if (unit === 'cm') return `${cm} cm`;
  const inches = Math.round(cm / CM_PER_INCH);
  return `${Math.floor(inches / 12)} ft ${inches % 12} in`;
}

/** The units, as the snapshot names them. */
export function unitsText(body: WeightUnit, height: HeightUnit, workouts: WeightUnit): string {
  const name = (unit: WeightUnit) => (unit === 'lb' ? 'pounds' : 'kilograms');
  return [
    `body weight in ${name(body)}`,
    `height in ${height === 'ft' ? 'feet and inches' : 'centimetres'}`,
    `workout weights in ${name(workouts)}`,
  ].join(', ');
}

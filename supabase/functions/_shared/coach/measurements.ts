// The body measurements Bite proposes and a connected assistant logs (#917, ADR 0223), given as the
// user says them: in centimetres or inches, body fat in percent. Both keep them as the app does,
// in centimetres, one decimal.
import { z } from 'zod';

import type { Database } from '../database.types.ts';
import { lengthToCm, type LengthUnit, toTenth } from '../units.ts';

export type MeasurementKind = Database['public']['Enums']['body_measurement'];

/** The lengths a tool takes, by the name it gives them, and the kind each is kept as. */
const LENGTHS = {
  waist: 'waist',
  hips: 'hips',
  chest: 'chest',
  neck: 'neck',
  upperArm: 'upper_arm',
  thigh: 'thigh',
  calf: 'calf',
} as const satisfies Record<string, MeasurementKind>;

const LENGTH = z.number().positive().max(1000);

/** What a tool to log measurements takes: today's, at least one, in the unit given. */
export const MEASUREMENT_ARGS = z
  .object({
    unit: z.enum(['cm', 'in']).describe('The unit the lengths are in.'),
    ...Object.fromEntries(Object.keys(LENGTHS).map((name) => [name, LENGTH.optional()])),
    bodyFatPercent: z
      .number()
      .positive()
      .max(100)
      .optional()
      .describe(
        'Body fat in percent, as measured by a scale or a scan; leave it out to have it estimated.',
      ),
  })
  .refine(
    (args) =>
      Object.keys(LENGTHS).some((name) => (args as Record<string, unknown>)[name] !== undefined) ||
      args.bodyFatPercent !== undefined,
    'Give at least one measurement.',
  ) as z.ZodType<MeasurementArgs>;

export type MeasurementArgs = { unit: 'cm' | 'in'; bodyFatPercent?: number } & Partial<
  Record<keyof typeof LENGTHS, number>
>;

/** The values given, by kind, in centimetres, or in percent for body fat. */
export function measurementValues(args: MeasurementArgs): Partial<Record<MeasurementKind, number>> {
  const values: Partial<Record<MeasurementKind, number>> = {};
  for (const [name, kind] of Object.entries(LENGTHS)) {
    const value = args[name as keyof typeof LENGTHS];
    if (value !== undefined) values[kind] = lengthToCm(args.unit, value);
  }
  if (args.bodyFatPercent !== undefined) {
    values.body_fat = toTenth(args.bodyFatPercent);
  }
  return values;
}

/** The ranges the database keeps, as a refusal tells them. */
export const MEASUREMENT_RANGE = 'A length is 10 to 250 cm (4 to 98 in), and body fat 2 to 75 %.';

/** A length's field named with its unit, as "waistCm" or "upperArmIn", by the tools' names. */
export function lengthKey(kind: MeasurementKind, unit: LengthUnit): string {
  const name = Object.entries(LENGTHS).find(([, each]) => each === kind)?.[0] ?? kind;
  return `${name}${unit === 'in' ? 'In' : 'Cm'}`;
}

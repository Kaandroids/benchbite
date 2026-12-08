import { assertEquals } from '@std/assert';

import { heightText, unitsText, weightText } from './units.ts';

Deno.test('writes a weight in the unit, to a tenth or the decimals asked', () => {
  assertEquals(weightText('kg', 82.4), '82.4 kg');
  assertEquals(weightText('lb', 82.4), '181.7 lb');
  assertEquals(weightText('lb', 0.5, 2), '1.1 lb');
  assertEquals(weightText('kg', 0.32, 2), '0.32 kg');
});

Deno.test('writes a height in centimetres, or in feet and whole inches', () => {
  assertEquals(heightText('cm', 180), '180 cm');
  assertEquals(heightText('ft', 180), '5 ft 11 in');
  assertEquals(heightText('ft', 182), '6 ft 0 in');
});

Deno.test('names the units of the body and of workouts apart', () => {
  assertEquals(
    unitsText('lb', 'cm', 'kg'),
    'body weight in pounds, height in centimetres, workout weights in kilograms',
  );
});

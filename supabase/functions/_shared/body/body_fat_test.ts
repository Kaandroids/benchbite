import { assertEquals } from '@std/assert';

import { bodyFatDays, navyBodyFat } from './body_fat.ts';

Deno.test('a man’s body fat comes from his waist, neck and height', () => {
  assertEquals(
    navyBodyFat({ sex: 'male', heightCm: 180, waistCm: 82.5, neckCm: 38, hipsCm: null }),
    14.1,
  );
});

Deno.test('a woman’s body fat takes her hips too', () => {
  assertEquals(
    navyBodyFat({ sex: 'female', heightCm: 165, waistCm: 72, neckCm: 32, hipsCm: 98 }),
    27.4,
  );
  assertEquals(
    navyBodyFat({ sex: 'female', heightCm: 165, waistCm: 72, neckCm: 32, hipsCm: null }),
    null,
  );
});

Deno.test('there is no estimate without the sex or the measurements it needs', () => {
  const measured = { heightCm: 175, waistCm: 85, neckCm: 38, hipsCm: 100 };
  assertEquals(navyBodyFat({ ...measured, sex: 'unspecified' }), null);
  assertEquals(navyBodyFat({ ...measured, sex: 'male', neckCm: null }), null);
  assertEquals(navyBodyFat({ ...measured, sex: 'male', waistCm: null }), null);
});

Deno.test('figures that give no likely body fat give no estimate', () => {
  assertEquals(
    navyBodyFat({ sex: 'male', heightCm: 180, waistCm: 38, neckCm: 40, hipsCm: null }),
    null,
  );
  assertEquals(
    navyBodyFat({ sex: 'male', heightCm: 180, waistCm: 45, neckCm: 44, hipsCm: null }),
    null,
  );
});

Deno.test('each day takes the latest girths up to it, and an entered value wins', () => {
  const man = { sex: 'male' as const, heightCm: 180 };
  assertEquals(
    bodyFatDays(
      [
        { kind: 'waist', measuredOn: '2026-12-13', value: 82.5 },
        { kind: 'waist', measuredOn: '2026-11-01', value: 86 },
        // Without a neck yet, the first waist has no estimate.
        { kind: 'neck', measuredOn: '2026-11-15', value: 38 },
        { kind: 'body_fat', measuredOn: '2026-11-29', value: 18.9 },
        { kind: 'waist', measuredOn: '2026-11-29', value: 83 },
        { kind: 'chest', measuredOn: '2026-12-01', value: 101 },
      ],
      man,
    ),
    [
      { measuredOn: '2026-11-15', value: 16.9, estimated: true },
      { measuredOn: '2026-11-29', value: 18.9, estimated: false },
      { measuredOn: '2026-12-13', value: 14.1, estimated: true },
    ],
  );
});

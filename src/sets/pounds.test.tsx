// Workouts in pounds (#794, ADR 0188): what each place shows of a weight stored in kilograms, once
// workouts follow a profile of pounds.
import { useMetricFormat, weightMetricIn } from '@/history/record-format';
import { useTotalFormat } from '@/history/format';
import { render, renderHook, screen } from '@/test/render';

import { useRecordFormat, useRecordGainFormat } from './records';
import { SetHeader } from './set-table';
import { useDescribeSet } from './set-words';
import { setKindOf } from './fields';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('./pounds-flag', () => ({ POUNDS_IN_WORKOUTS: true }));
jest.mock('@/weight/weights', () => ({ useWeightUnit: () => ({ data: 'lb' }) }));

const LIFTED = setKindOf(['weight', 'reps'], { reps: { min: 8, max: 12 } });
const SET = { weightKg: 61.23, reps: 8, seconds: null, meters: null };

it('describes a set in pounds, to a tenth', async () => {
  const { result } = await renderHook(useDescribeSet);
  expect(result.current(SET, LIFTED)).toBe('135 lb × 8');
  expect(result.current({ ...SET, weightKg: 60 }, LIFTED)).toBe('132.3 lb × 8');
});

it('heads the weight column in pounds', async () => {
  await render(<SetHeader kind={LIFTED} showLast={false} />);
  expect(screen.getByText('LB')).toBeOnTheScreen();
});

it('writes records and what they beat in pounds', async () => {
  const { result: record } = await renderHook(useRecordFormat);
  expect(record.current({ kind: 'heaviest', value: 61.23, set: SET })).toBe('135 lb');
  expect(record.current({ kind: 'one_rep_max', value: 77.6, set: SET })).toBe('171 lb');
  const { result: gain } = await renderHook(useRecordGainFormat);
  expect(gain.current({ kind: 'heaviest', value: 63.5, previous: 61.23 })).toBe('+5 lb');
  expect(gain.current({ kind: 'best_set', value: 500, previous: 400 })).toBe('+220.5 lb volume');
});

it('adds up a workout and charts its progress in pounds', async () => {
  const { result: total } = await renderHook(useTotalFormat);
  expect(total.current({ kind: 'volume', kilograms: 1000 })).toBe('2,205 lb');
  expect(weightMetricIn('lb', 'heaviest', 100)).toBeCloseTo(220.46);
  expect(weightMetricIn('lb', 'mostReps', 12)).toBe(12);
  const { result: metric } = await renderHook(useMetricFormat);
  expect(metric.current.value('heaviest', 220.46)).toBe('220.5 lb');
});

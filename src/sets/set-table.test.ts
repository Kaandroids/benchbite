import { readSetValue, showSetValue } from './set-table';

// The unit workouts show reads the profile through it.
jest.mock('@/lib/supabase', () => ({ supabase: {} }));

describe('readSetValue', () => {
  it('reads weights to a quarter kilogram and other values as whole numbers', () => {
    expect(readSetValue('weightKg', '80,4', 'kg')).toBe(80.5);
    expect(readSetValue('reps', '8.4', 'kg')).toBe(8);
    expect(readSetValue('meters', '2000', 'kg')).toBe(2000);
  });

  it('rounds a weight in kilograms once, to the quarter kilogram', () => {
    expect(readSetValue('weightKg', '77.13', 'kg')).toBe(77.25);
    expect(readSetValue('weightKg', '0.13', 'kg')).toBe(0.25);
  });

  it('reads nothing for a value that rounds to nothing', () => {
    expect(readSetValue('reps', '0.4', 'kg')).toBeNull();
    expect(readSetValue('weightKg', '0.1', 'kg')).toBeNull();
    expect(readSetValue('meters', '0,3', 'kg')).toBeNull();
  });

  it('reads nothing for no value, and the most a set holds for a larger one', () => {
    expect(readSetValue('reps', '', 'kg')).toBeNull();
    expect(readSetValue('reps', 'abc', 'kg')).toBeNull();
    expect(readSetValue('reps', '5000', 'kg')).toBe(999);
  });

  it('reads a weight typed in pounds as kilograms, to the hundredth that keeps a half pound', () => {
    expect(readSetValue('weightKg', '135', 'lb')).toBe(61.23);
    expect(readSetValue('weightKg', '135,5', 'lb')).toBe(61.46);
    // Reps stay reps.
    expect(readSetValue('reps', '8', 'lb')).toBe(8);
  });
});

describe('showSetValue', () => {
  const german = new Intl.NumberFormat('de', { maximumFractionDigits: 2, useGrouping: false });
  const number = (value: number) => german.format(value);

  it('writes a number as the app language does, and a time as minutes and seconds', () => {
    expect(showSetValue('weightKg', 77.5, number, 'kg')).toBe('77,5');
    expect(showSetValue('meters', 2000, number, 'kg')).toBe('2000');
    expect(showSetValue('seconds', 90, number, 'kg')).toBe('1:30');
  });

  it('shows a weight in pounds to one decimal, as it was typed', () => {
    expect(showSetValue('weightKg', 61.23, number, 'lb')).toBe('135');
    expect(showSetValue('weightKg', 61.46, number, 'lb')).toBe('135,5');
    expect(showSetValue('weightKg', 60, number, 'lb')).toBe('132,3');
  });

  it('shows nothing for no value', () => {
    expect(showSetValue('reps', null, number, 'kg')).toBe('');
  });
});

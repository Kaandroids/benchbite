import { lowestCalories, readTargetsForm, targetsFormOf } from './targets-form';

const form = (calories: string, protein: string, carbs: string, fat: string) => ({
  calories,
  protein,
  carbs,
  fat,
});

describe('readTargetsForm', () => {
  it('reads whole numbers, and what the macros make', () => {
    expect(readTargetsForm(form('2200', '160', '240', '65'), 1500)).toEqual({
      kind: 'valid',
      targets: { calories: 2200, proteinG: 160, carbsG: 240, fatG: 65 },
      macroCalories: 2185,
    });
  });

  it('allows a few kcal over the calories, from rounding', () => {
    // 2,225 kcal from the macros against 2,200: 25 over, within 5 %.
    expect(readTargetsForm(form('2200', '160', '250', '65'), 1500).kind).toBe('valid');
  });

  it('refuses macros that make more than the calories', () => {
    expect(readTargetsForm(form('1800', '180', '240', '70'), 1500)).toEqual({
      kind: 'tooMuchMacros',
      macroCalories: 2310,
      calories: 1800,
    });
  });

  it('needs every value, whole and within its limits', () => {
    for (const values of [
      form('', '160', '240', '65'),
      form('2200.5', '160', '240', '65'),
      form('700', '10', '10', '10'),
      form('7000', '160', '240', '65'),
      form('2200', '600', '240', '65'),
    ]) {
      expect(readTargetsForm(values, null).kind).toBe('incomplete');
    }
  });

  it("refuses calories under the user's floor", () => {
    expect(readTargetsForm(form('1400', '100', '150', '40'), 1500)).toEqual({
      kind: 'belowFloor',
      floor: 1500,
    });
    expect(readTargetsForm(form('900', '', '150', '40'), 1200)).toEqual({
      kind: 'belowFloor',
      floor: 1200,
    });
    expect(readTargetsForm(form('1500', '100', '150', '40'), 1500).kind).toBe('valid');
  });

  it('leaves the floor to the database when it is not known', () => {
    expect(readTargetsForm(form('900', '50', '100', '20'), null).kind).toBe('valid');
    expect(lowestCalories(null)).toBe(800);
    expect(lowestCalories(1350)).toBe(1350);
  });

  it('starts from given targets', () => {
    expect(targetsFormOf({ calories: 1940, proteinG: 135, carbsG: 229, fatG: 54 })).toEqual(
      form('1940', '135', '229', '54'),
    );
  });
});

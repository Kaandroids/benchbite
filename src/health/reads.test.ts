import { readTexts } from './reads';

it('names body measurements as body fat alone on Health Connect, which has no waist', () => {
  expect(readTexts('measurements', 'appleHealth')).toBe('measurements');
  expect(readTexts('measurements', 'healthConnect')).toBe('bodyFat');
  expect(readTexts('weight', 'healthConnect')).toBe('weight');
});

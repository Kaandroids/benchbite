import { useSetUnits, useUnits } from '@/profile/units';
import { fireEvent, render, screen } from '@/test/render';

import { UnitsSection } from './units-section';

jest.mock('@/profile/units', () => ({
  ...jest.requireActual('@/profile/units'),
  useUnits: jest.fn(),
  useSetUnits: jest.fn(),
}));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));

describe('UnitsSection', () => {
  it('changes the units of weight and height as one choice', async () => {
    const mutate = jest.fn();
    jest.mocked(useUnits).mockReturnValue({ data: { weight: 'kg', height: 'cm' } } as never);
    jest.mocked(useSetUnits).mockReturnValue({ mutate } as never);
    await render(<UnitsSection />);
    expect(screen.getByRole('radio', { name: 'kg · cm' })).toBeChecked();
    expect(
      screen.getByText('Weight for your workouts and your body, height for your body.'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('radio', { name: 'lb · ft, in' }));
    expect(mutate).toHaveBeenCalledWith({ weight: 'lb', height: 'ft' });
  });
});

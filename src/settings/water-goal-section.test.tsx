import { router } from 'expo-router';

import { fireEvent, render, screen } from '@/test/render';
import { useSetWaterGoal, useWaterGoal } from '@/profile/water-goal';

import { WaterGoalSection } from './water-goal-section';

jest.mock('@/profile/water-goal', () => ({
  ...jest.requireActual('@/profile/water-goal'),
  useWaterGoal: jest.fn(),
  useSetWaterGoal: jest.fn(),
}));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

describe('WaterGoalSection', () => {
  it('changes the daily water goal', async () => {
    const mutate = jest.fn();
    jest.mocked(useWaterGoal).mockReturnValue({ data: 2000 } as never);
    jest.mocked(useSetWaterGoal).mockReturnValue({ mutate } as never);
    await render(<WaterGoalSection />);
    expect(screen.getByRole('radio', { name: '2 L' })).toBeChecked();
    await fireEvent.press(screen.getByRole('radio', { name: '2.5 L' }));
    expect(mutate).toHaveBeenCalledWith(2500);
  });

  it('says the goal is an estimate, and links to where the guide comes from', async () => {
    jest.mocked(useWaterGoal).mockReturnValue({ data: 2000 } as never);
    jest.mocked(useSetWaterGoal).mockReturnValue({ mutate: jest.fn() } as never);
    await render(<WaterGoalSection />);
    expect(screen.getByText('These are estimates, not medical advice.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('How we work these out'));
    expect(router.push).toHaveBeenCalledWith('/sources');
  });
});

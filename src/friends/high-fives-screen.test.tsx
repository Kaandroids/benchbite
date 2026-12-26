import { fireEvent, render, screen } from '@/test/render';

import { useMyHighFives, type HighFive } from './feed';
import { HighFivesScreen } from './high-fives-screen';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/profile/social-profile', () => ({ useProfilePhotoUrl: () => null }));
jest.mock('./feed', () => ({
  ...jest.requireActual<object>('./feed'),
  useMyHighFives: jest.fn(),
}));

const friend = { userId: 'b', name: 'Ben', username: 'ben', photoPath: null, since: '' };
const at = new Date(2026, 11, 26, 18, 30).toISOString();
const loaded = (data: HighFive[]) =>
  jest
    .mocked(useMyHighFives)
    .mockReturnValue({ data, isSuccess: true, status: 'success' } as never);

it('names the workout or the meal each high five was for, and opens the friend', async () => {
  loaded([
    { friend, key: 'workout:1', at, workoutName: 'Pull' },
    { friend, key: 'meals:2026-12-26:lunch', at, workoutName: null },
  ]);
  const onOpenFriend = jest.fn();
  await render(<HighFivesScreen onBack={jest.fn()} onOpenFriend={onOpenFriend} />);
  expect(screen.getByText(/For your workout: Pull/)).toBeTruthy();
  expect(screen.getByText(/For your meal: Lunch/)).toBeTruthy();
  await fireEvent.press(screen.getAllByText('Ben')[0]!);
  expect(onOpenFriend).toHaveBeenCalledWith('b');
});

it('says when there are none yet', async () => {
  loaded([]);
  await render(<HighFivesScreen onBack={jest.fn()} onOpenFriend={jest.fn()} />);
  expect(screen.getByText('No high fives yet.')).toBeTruthy();
});

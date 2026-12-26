import { render, screen } from '@/test/render';

import type { FeedEntry } from './feed';
import { FeedCard } from './feed-card';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/profile/social-profile', () => ({ useProfilePhotoUrl: () => null }));
jest.mock('@/sets/workout-unit', () => ({
  useWholeWeight: () => ({
    unit: 'lb',
    whole: (kg: number) => Math.round(kg * 2.20462).toLocaleString('en'),
  }),
}));

const workout: FeedEntry = {
  kind: 'workout',
  key: 'workout:1',
  at: new Date().toISOString(),
  name: 'Pull',
  minutes: 52,
  liftedKg: 1000,
  sets: 18,
  friend: { userId: 'b', name: 'Ben', username: 'ben', photoPath: null, since: '' },
  highFives: 0,
  myHighFive: false,
};

it('shows the weight lifted in the user’s unit', async () => {
  await render(<FeedCard entry={workout} onHighFive={jest.fn()} onOpenFriend={jest.fn()} />);
  expect(screen.getByText('2,205 lb')).toBeTruthy();
});

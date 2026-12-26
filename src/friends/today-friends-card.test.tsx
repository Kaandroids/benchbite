import { router } from 'expo-router';

import { useIsAccount } from '@/providers/session-provider';
import { fireEvent, render, screen } from '@/test/render';

import { useFeedSummary } from './feed';
import { TodayFriendsCard } from './today-friends-card';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/providers/session-provider', () => ({ useIsAccount: jest.fn() }));
jest.mock('./feed', () => ({ ...jest.requireActual<object>('./feed'), useFeedSummary: jest.fn() }));

const ben = { userId: 'b', name: 'Ben', username: 'ben', photoPath: null, since: '' };

function mock(summary: object) {
  jest.mocked(useIsAccount).mockReturnValue(true);
  jest.mocked(useFeedSummary).mockReturnValue({ data: summary } as never);
}

beforeEach(() => jest.clearAllMocks());

it('says who trained today, counts what is new and opens Friends', async () => {
  mock({ friends: 2, newEntries: 3, trainedToday: [ben], latest: null, requests: 0 });
  await render(<TodayFriendsCard />);
  expect(screen.getByText('Trained today: Ben')).toBeTruthy();
  expect(screen.getByText('3')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button'));
  expect(router.push).toHaveBeenCalledWith('/friends');
});

it('invites to the first friend', async () => {
  mock({ friends: 0, newEntries: 0, trainedToday: [], latest: null, requests: 0 });
  await render(<TodayFriendsCard />);
  expect(screen.getByText('Add a friend with your code or link')).toBeTruthy();
});

it('says a request waits before anything else', async () => {
  mock({ friends: 1, newEntries: 0, trainedToday: [ben], latest: null, requests: 1 });
  await render(<TodayFriendsCard />);
  expect(screen.getByText('Friend requests: 1')).toBeTruthy();
});

it('says nothing is new', async () => {
  mock({ friends: 3, newEntries: 0, trainedToday: [], latest: null, requests: 0 });
  await render(<TodayFriendsCard />);
  expect(screen.getByText('Nothing new since you looked')).toBeTruthy();
});

it('counts what is new and names the latest entry', async () => {
  mock({
    friends: 2,
    newEntries: 2,
    trainedToday: [],
    latest: { kind: 'meals', meal: 'lunch', friend: ben, at: '' },
    requests: 0,
  });
  await render(<TodayFriendsCard />);
  expect(screen.getByText('Ben · Meal: Lunch')).toBeTruthy();
});

it('tells a guest that friends need an account', async () => {
  jest.mocked(useIsAccount).mockReturnValue(false);
  jest.mocked(useFeedSummary).mockReturnValue({ data: undefined } as never);
  await render(<TodayFriendsCard />);
  expect(screen.getByText('Needs a free account')).toBeTruthy();
});

import { useIsAccount } from '@/providers/session-provider';
import { act, fireEvent, render, screen, waitFor } from '@/test/render';

import { useFeedSummary, useFriendsFeed, useMarkFeedSeen, useSetHighFive } from './feed';
import { useFriendAction, useFriendsOverview } from './friends';
import { FriendsHomeScreen } from './friends-home-screen';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return { useFocusEffect: (effect: () => void) => useEffect(effect, [effect]) };
});
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/providers/session-provider', () => ({ useIsAccount: jest.fn() }));
jest.mock('@/profile/social-profile', () => ({ useProfilePhotoUrl: () => null }));
jest.mock('./feed', () => ({
  ...jest.requireActual<object>('./feed'),
  useFeedSummary: jest.fn(),
  useFriendsFeed: jest.fn(),
  useMarkFeedSeen: jest.fn(),
  useSetHighFive: jest.fn(),
}));
jest.mock('./friends', () => ({
  ...jest.requireActual<object>('./friends'),
  useFriendsOverview: jest.fn(),
  useFriendAction: jest.fn(),
}));
jest.mock('./sharing', () => ({
  ...jest.requireActual<object>('./sharing'),
  useMySharing: () => ({ data: { consentGivenAt: null, defaults: [], friends: [] } }),
}));

const markSeen = jest.fn();
const highFive = jest.fn();
const props = {
  onBack: jest.fn(),
  onAdd: jest.fn(),
  onOpenList: jest.fn(),
  onOpenPrivacy: jest.fn(),
  onOpenProfile: jest.fn(),
  onOpenFriend: jest.fn(),
  onOpenSharing: jest.fn(),
  onOpenHighFives: jest.fn(),
  onCreateAccount: jest.fn(),
};
const ben = { userId: 'b', name: 'Ben', username: 'ben', photoPath: null, since: '' };

function mock(friends = 1, entries: object[] = []) {
  jest.mocked(useIsAccount).mockReturnValue(true);
  jest.mocked(useFeedSummary).mockReturnValue({
    data: { friends, newEntries: 0, trainedToday: friends ? [ben] : [], latest: null, requests: 0 },
  } as never);
  jest.mocked(useFriendsFeed).mockReturnValue({
    data: { pages: [entries], pageParams: [undefined] },
    hasNextPage: false,
  } as never);
  jest.mocked(useMarkFeedSeen).mockReturnValue({ mutate: markSeen } as never);
  jest.mocked(useSetHighFive).mockReturnValue({ mutate: highFive } as never);
  jest.mocked(useFriendsOverview).mockReturnValue({
    data: { friends: [ben], received: [], sent: [], blocked: [] },
  } as never);
  jest.mocked(useFriendAction).mockReturnValue({ mutate: jest.fn() } as never);
}

beforeEach(() => jest.clearAllMocks());

it('marks the feed as seen and shows who trained today', async () => {
  mock(1, [
    {
      kind: 'workout',
      key: 'workout:1',
      at: new Date().toISOString(),
      name: 'Pull',
      minutes: 52,
      liftedKg: 6840,
      sets: 18,
      friend: ben,
      highFives: 2,
      myHighFive: false,
    },
  ]);
  await render(<FriendsHomeScreen {...props} />);
  expect(markSeen).toHaveBeenCalled();
  expect(screen.getByText('Trained today')).toBeTruthy();
  expect(screen.getByText(/Finished a workout: Pull/)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Give a high five' }));
  expect(highFive).toHaveBeenCalledWith(
    expect.objectContaining({ given: true }),
    expect.anything(),
  );
  // The strip and the entry both open Ben.
  for (const link of screen.getAllByRole('link', { name: 'Ben' })) await fireEvent.press(link);
  expect(props.onOpenFriend).toHaveBeenCalledTimes(2);
  // A high five that fails says so.
  const [, options] = highFive.mock.calls[0] as [unknown, { onError: () => void }];
  await act(() => options.onError());
  expect(screen.getByText('That couldn’t be saved. Try again.')).toBeTruthy();
});

it('invites to add a friend before the first one', async () => {
  mock(0);
  await render(<FriendsHomeScreen {...props} />);
  expect(
    screen.getByText('See what friends choose to share, and give them a high five.'),
  ).toBeTruthy();
  // The plus in the top bar and the button under the message both add one.
  const buttons = screen.getAllByRole('button', { name: 'Add a friend' });
  expect(buttons).toHaveLength(2);
  await fireEvent.press(buttons[1]!);
  expect(props.onAdd).toHaveBeenCalled();
});

it('opens My friends, Privacy and My profile from the menu', async () => {
  mock(1);
  await render(<FriendsHomeScreen {...props} />);
  await fireEvent.press(
    screen.getByRole('button', { name: 'More: my friends, privacy, my profile' }),
  );
  expect(screen.getByRole('button', { name: 'My friends' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Privacy' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'My profile' })).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Privacy' }));
  await waitFor(() => expect(props.onOpenPrivacy).toHaveBeenCalled());
});

it('opens the high fives received, and loads more of the feed', async () => {
  mock(1);
  const fetchNextPage = jest.fn(() => Promise.resolve());
  jest.mocked(useFriendsFeed).mockReturnValue({
    data: { pages: [[]], pageParams: [undefined] },
    hasNextPage: true,
    fetchNextPage,
  } as never);
  await render(<FriendsHomeScreen {...props} />);
  await fireEvent.press(screen.getByText('High fives for you'));
  expect(props.onOpenHighFives).toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Show more' }));
  expect(fetchNextPage).toHaveBeenCalled();
});

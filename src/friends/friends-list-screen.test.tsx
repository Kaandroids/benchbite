import { useIsAccount } from '@/providers/session-provider';
import { fireEvent, render, screen } from '@/test/render';

import { useFriendAction, useFriendsOverview } from './friends';
import { FriendsListScreen } from './friends-list-screen';

jest.mock('@/providers/session-provider', () => ({ useIsAccount: jest.fn() }));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('./friends', () => ({
  ...jest.requireActual<object>('./friends'),
  useFriendsOverview: jest.fn(),
  useFriendAction: jest.fn(),
}));
jest.mock('@/profile/social-profile', () => ({ useProfilePhotoUrl: () => null }));

const actions: Record<string, jest.Mock> = {};
const props = {
  onBack: jest.fn(),
  onAdd: jest.fn(),
  onCreateAccount: jest.fn(),
  onOpenPrivacy: jest.fn(),
  onOpenProfile: jest.fn(),
  onDoneShown: jest.fn(),
};
const card = (userId: string, name: string, username: string) => ({
  userId,
  name,
  username,
  photoPath: null,
  since: '',
});

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useIsAccount).mockReturnValue(true);
  jest.mocked(useFriendsOverview).mockReturnValue({
    data: {
      friends: [card('b', 'Ben', 'ben')],
      received: [],
      sent: [card('c', 'Can', 'can')],
      blocked: [{ userId: 'd', name: 'Dora', since: '' }],
    },
  } as never);
  jest.mocked(useFriendAction).mockImplementation((action: string) => {
    actions[action] ??= jest.fn();
    return { mutate: actions[action] } as never;
  });
});

it('lists friends, requests sent and blocked users', async () => {
  await render(<FriendsListScreen {...props} />);
  expect(screen.getByText('Ben')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
  expect(actions.cancel).toHaveBeenCalledWith('c', expect.anything());
  await fireEvent.press(screen.getByRole('button', { name: 'Unblock' }));
  expect(actions.unblock).toHaveBeenCalledWith('d', expect.anything());
});

it('opens Privacy and a friend’s profile', async () => {
  await render(<FriendsListScreen {...props} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Privacy' }));
  expect(props.onOpenPrivacy).toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Ben, @ben' }));
  expect(props.onOpenProfile).toHaveBeenCalledWith('b');
});

it.each([
  ['removed', 'Removed from friends'],
  ['blocked', 'Blocked'],
] as const)('says so when a profile comes back %s', async (done, message) => {
  const { rerender } = await render(<FriendsListScreen {...props} />);
  expect(screen.queryByText(message)).toBeNull();
  await rerender(<FriendsListScreen {...props} done={done} />);
  expect(screen.getByText(message)).toBeTruthy();
  expect(props.onDoneShown).toHaveBeenCalledTimes(1);
});

it('adds a friend from the top bar', async () => {
  await render(<FriendsListScreen {...props} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Add a friend' }));
  expect(props.onAdd).toHaveBeenCalled();
});

it('says a profile was reported and blocked', async () => {
  await render(<FriendsListScreen {...props} done="reportedBlocked" />);
  expect(screen.getByText('Reported and blocked. Thanks, we’ll look at it.')).toBeTruthy();
});

it.each(['hello', 'constructor'])('says nothing for “%s” in a link', async (done) => {
  await render(<FriendsListScreen {...props} done={done as never} />);
  expect(screen.queryByText('Blocked')).toBeNull();
  expect(screen.queryByText('Removed from friends')).toBeNull();
  expect(screen.queryByText('Reported and blocked. Thanks, we’ll look at it.')).toBeNull();
});

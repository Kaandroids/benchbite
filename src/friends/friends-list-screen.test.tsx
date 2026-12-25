import { useIsAccount } from '@/providers/session-provider';
import { fireEvent, render, screen, waitFor } from '@/test/render';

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
  onOpenSharing: jest.fn(),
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

it('removes or blocks a friend from their menu', async () => {
  await render(<FriendsListScreen {...props} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Ben, @ben' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Block' }));
  expect(actions.block).toHaveBeenCalledWith('b', expect.anything());
});

it('says when blocking failed', async () => {
  await render(<FriendsListScreen {...props} />);
  actions.block?.mockImplementation((_id: string, options?: { onError?: () => void }) =>
    options?.onError?.(),
  );
  await fireEvent.press(screen.getByRole('button', { name: 'Ben, @ben' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Block' }));
  expect(screen.getByText('That couldn’t be saved. Try again.')).toBeTruthy();
});

it('opens Privacy and what a friend sees', async () => {
  await render(<FriendsListScreen {...props} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Privacy' }));
  expect(props.onOpenPrivacy).toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Ben, @ben' }));
  await fireEvent.press(screen.getByRole('button', { name: 'What this friend sees' }));
  await waitFor(() => expect(props.onOpenSharing).toHaveBeenCalledWith('b'));
});

it('adds a friend from the top bar', async () => {
  await render(<FriendsListScreen {...props} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Add a friend' }));
  expect(props.onAdd).toHaveBeenCalled();
});

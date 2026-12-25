import { fireEvent, render, screen } from '@/test/render';

import { FriendSharingScreen } from './friend-sharing-screen';
import { useFriendsOverview } from './friends';
import { useChangeSharing, useMySharing } from './sharing';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/providers/session-provider', () => ({ useIsAccount: () => true }));
jest.mock('./friends', () => ({
  ...jest.requireActual<object>('./friends'),
  useFriendsOverview: jest.fn(),
}));
jest.mock('./sharing', () => ({
  ...jest.requireActual<object>('./sharing'),
  useMySharing: jest.fn(),
  useChangeSharing: jest.fn(),
}));

const mutateAsync = jest.fn().mockResolvedValue(undefined);

beforeEach(() => {
  jest.clearAllMocks();
  mutateAsync.mockResolvedValue(undefined);
  jest.mocked(useFriendsOverview).mockReturnValue({
    data: {
      friends: [{ userId: 'b', name: 'Ben', username: 'ben', photoPath: null, since: '' }],
      received: [],
      sent: [],
      blocked: [],
    },
  } as never);
  jest.mocked(useMySharing).mockReturnValue({
    data: {
      consentGivenAt: '2026-12-27T10:00:00Z',
      defaults: ['workouts'],
      friends: [{ userId: 'b', exceptions: { body: true }, sharesWithMe: [] }],
    },
  } as never);
  jest.mocked(useChangeSharing).mockReturnValue({ mutateAsync, isPending: false } as never);
});

it('shows each scope by the default or this friend’s exception', async () => {
  await render(<FriendSharingScreen friendId="b" onBack={jest.fn()} />);
  expect(screen.getByText('Default · On')).toBeTruthy();
  expect(screen.getByText('Just for this friend')).toBeTruthy();
  expect(screen.getByRole('switch', { name: 'Weight and measurements' }).props.value).toBe(true);
});

it('changes a scope for this friend, and goes back to the default', async () => {
  await render(<FriendSharingScreen friendId="b" onBack={jest.fn()} />);
  await fireEvent(screen.getByRole('switch', { name: 'Workouts' }), 'valueChange', false);
  expect(mutateAsync).toHaveBeenCalledWith({
    kind: 'exception',
    friendId: 'b',
    scope: 'workouts',
    shared: false,
  });
  await fireEvent.press(screen.getByRole('button', { name: 'Back to my default' }));
  expect(mutateAsync).toHaveBeenCalledWith({ kind: 'reset', friendId: 'b' });
});

it('says when the person is no longer a friend', async () => {
  await render(<FriendSharingScreen friendId="z" onBack={jest.fn()} />);
  expect(screen.getByText('This person is no longer your friend.')).toBeTruthy();
});

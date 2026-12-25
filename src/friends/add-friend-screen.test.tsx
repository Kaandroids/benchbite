import { Alert, Share } from 'react-native';

import { useIsAccount } from '@/providers/session-provider';
import { fireEvent, render, screen, waitFor } from '@/test/render';

import { AddFriendScreen } from './add-friend-screen';
import {
  useFriendAction,
  useFriendCode,
  useFriendsOverview,
  UsernameNeededError,
  useRenewFriendCode,
  useSendFriendRequest,
} from './friends';

jest.mock('@/providers/session-provider', () => ({ useIsAccount: jest.fn() }));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('./friends', () => ({
  ...jest.requireActual<object>('./friends'),
  useFriendCode: jest.fn(),
  useRenewFriendCode: jest.fn(),
  useSendFriendRequest: jest.fn(),
  useFriendsOverview: jest.fn(),
  useFriendAction: jest.fn(),
}));
jest.mock('@/profile/social-profile', () => ({ useProfilePhotoUrl: () => null }));
jest.mock('./sharing', () => ({
  ...jest.requireActual<object>('./sharing'),
  useMySharing: () => ({ data: { consentGivenAt: null, defaults: ['workouts'], friends: [] } }),
}));

const send = jest.fn();
const renew = jest.fn();
const act = jest.fn();
const props = {
  onBack: jest.fn(),
  onOpenProfile: jest.fn(),
  onCreateAccount: jest.fn(),
  onOpenFriends: jest.fn(),
  onOpenSharing: jest.fn(),
};
const ANNA = { userId: 'a', name: 'Anna', username: 'anna', photoPath: null, since: '' };

function mock({ code = { data: '7Q4F-K2MX' } as object, sent = undefined as unknown } = {}) {
  jest.mocked(useIsAccount).mockReturnValue(true);
  jest.mocked(useFriendCode).mockReturnValue(code as never);
  jest.mocked(useRenewFriendCode).mockReturnValue({ mutate: renew, isPending: false } as never);
  jest.mocked(useSendFriendRequest).mockReturnValue({
    mutate: send,
    reset: jest.fn(),
    data: sent,
    isPending: false,
    isError: false,
  } as never);
  jest.mocked(useFriendsOverview).mockReturnValue({
    data: { friends: [], received: [ANNA], sent: [ANNA], blocked: [] },
  } as never);
  jest.mocked(useFriendAction).mockReturnValue({ mutate: act } as never);
}

beforeEach(() => jest.clearAllMocks());

it('shows the code and shares its link', async () => {
  mock();
  const share = jest
    .spyOn(Share, 'share')
    .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
  await render(<AddFriendScreen {...props} />);
  expect(screen.getByText('7Q4F-K2MX')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Share link' }));
  expect(share).toHaveBeenCalledWith({
    message: 'Add me on Benchbite: https://www.benchbite.com/add/7Q4F-K2MX',
  });
});

it('asks before getting a new code', async () => {
  mock();
  const alert = jest.spyOn(Alert, 'alert');
  await render(<AddFriendScreen {...props} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Get a new code' }));
  const buttons = alert.mock.calls[0]?.[2] ?? [];
  buttons.find((button) => button.text === 'Get a new code')?.onPress?.();
  expect(renew).toHaveBeenCalled();
});

it('asks for a username before the code', async () => {
  mock({ code: { data: undefined, error: new UsernameNeededError() } });
  await render(<AddFriendScreen {...props} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Set up your profile' }));
  expect(props.onOpenProfile).toHaveBeenCalled();
});

it('sends a request with a friend’s code', async () => {
  mock();
  await render(<AddFriendScreen {...props} />);
  await fireEvent.changeText(screen.getByLabelText('Add with a friend’s code'), 'abcd efgh');
  await fireEvent.press(screen.getByRole('button', { name: 'Add' }));
  expect(send).toHaveBeenCalledWith('abcd efgh', expect.anything());
});

it('says a code finds no one', async () => {
  mock({ sent: 'unknown' });
  await render(<AddFriendScreen {...props} />);
  expect(screen.getByText('No one has this code. Check it with your friend.')).toBeTruthy();
});

it('accepts and declines requests, and leads to those sent', async () => {
  mock();
  await render(<AddFriendScreen {...props} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Accept' }));
  expect(act).toHaveBeenCalledWith('a', expect.anything());
  await fireEvent.press(screen.getByRole('button', { name: 'Decline' }));
  expect(act).toHaveBeenCalledWith('a', expect.anything());
  await fireEvent.press(screen.getByRole('button', { name: 'Sent requests · 1' }));
  expect(props.onOpenFriends).toHaveBeenCalled();
});

it('shows what a new friend sees, and leads to change it', async () => {
  mock();
  act.mockImplementation((_id: string, options?: { onSuccess?: (added: boolean) => void }) =>
    options?.onSuccess?.(true),
  );
  await render(<AddFriendScreen {...props} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Accept' }));
  expect(screen.getByText('What this friend sees from you')).toBeTruthy();
  expect(screen.getAllByText('On')).toHaveLength(1);
  await fireEvent.press(screen.getByRole('button', { name: 'Change' }));
  await waitFor(() => expect(props.onOpenSharing).toHaveBeenCalledWith('a'));
});

it('says nothing when a request was gone before it was accepted', async () => {
  mock();
  act.mockImplementation((_id: string, options?: { onSuccess?: (added: boolean) => void }) =>
    options?.onSuccess?.(false),
  );
  await render(<AddFriendScreen {...props} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Accept' }));
  expect(screen.queryByText('What this friend sees from you')).toBeNull();
});

it('says when accepting failed', async () => {
  mock();
  act.mockImplementation((_id: string, options?: { onError?: () => void }) => options?.onError?.());
  await render(<AddFriendScreen {...props} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Accept' }));
  expect(screen.getByText('That couldn’t be saved. Try again.')).toBeTruthy();
});

it('asks for a username when a code is sent without one', async () => {
  mock({ code: { data: undefined, error: new UsernameNeededError() } });
  jest.mocked(useSendFriendRequest).mockReturnValue({
    mutate: send,
    reset: jest.fn(),
    data: undefined,
    error: new UsernameNeededError(),
    isPending: false,
    isError: true,
  } as never);
  await render(<AddFriendScreen {...props} />);
  expect(screen.getAllByText('Choose a username first')).toHaveLength(2);
  expect(screen.queryByText('Couldn’t send the request. Try again.')).toBeNull();
});

it('drops the username message once the user has a code', async () => {
  mock();
  jest.mocked(useSendFriendRequest).mockReturnValue({
    mutate: send,
    reset: jest.fn(),
    data: undefined,
    error: new UsernameNeededError(),
    isPending: false,
    isError: true,
  } as never);
  await render(<AddFriendScreen {...props} />);
  expect(screen.queryByText('Choose a username first')).toBeNull();
});

it('asks a guest for an account', async () => {
  mock();
  jest.mocked(useIsAccount).mockReturnValue(false);
  await render(<AddFriendScreen {...props} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Create a free account' }));
  expect(props.onCreateAccount).toHaveBeenCalled();
});

import { Alert } from 'react-native';

import { fireEvent, render, screen, waitFor } from '@/test/render';

import { useFriendsOverview } from './friends';
import { PrivacyScreen } from './privacy-screen';
import { useChangeSharing, useMySharing } from './sharing';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/providers/session-provider', () => ({ useIsAccount: () => true }));
jest.mock('@/profile/social-profile', () => ({ useProfilePhotoUrl: () => null }));
jest.mock('./friends', () => ({
  ...jest.requireActual<object>('./friends'),
  useFriendsOverview: jest.fn(),
}));
jest.mock('./sharing', () => ({
  ...jest.requireActual<object>('./sharing'),
  useMySharing: jest.fn(),
  useChangeSharing: jest.fn(),
}));

const mutateAsync = jest.fn();
const props = { onBack: jest.fn(), onOpenFriend: jest.fn(), onOpenBlocked: jest.fn() };
const card = (userId: string, name: string) => ({
  userId,
  name,
  username: name.toLowerCase(),
  photoPath: null,
  since: '',
});

function mock(consentGivenAt: string | null) {
  jest.mocked(useFriendsOverview).mockReturnValue({
    data: {
      friends: [card('b', 'Ben'), card('c', 'Can')],
      received: [],
      sent: [],
      blocked: [],
    },
  } as never);
  jest.mocked(useMySharing).mockReturnValue({
    data: {
      consentGivenAt,
      defaults: ['workouts'],
      friends: [
        { userId: 'b', exceptions: { meals: true, workouts: false }, sharesWithMe: [] },
        { userId: 'c', exceptions: {}, sharesWithMe: [] },
      ],
    },
  } as never);
  jest.mocked(useChangeSharing).mockReturnValue({ mutateAsync, isPending: false } as never);
}

beforeEach(() => {
  jest.clearAllMocks();
  mutateAsync.mockResolvedValue(undefined);
});

it('lists the default and the friends with exceptions', async () => {
  mock('2026-12-27T10:00:00Z');
  await render(<PrivacyScreen {...props} />);
  expect(screen.getByRole('switch', { name: 'Workouts' }).props.value).toBe(true);
  expect(screen.getByText(/Also sees Meals and water · Doesn’t see Workouts/)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: /Ben/ }));
  expect(props.onOpenFriend).toHaveBeenCalledWith('b');
});

it('asks before sharing a scope with all friends', async () => {
  mock('2026-12-27T10:00:00Z');
  const alert = jest.spyOn(Alert, 'alert');
  await render(<PrivacyScreen {...props} />);
  await fireEvent(screen.getByRole('switch', { name: 'Records and streak' }), 'valueChange', true);
  expect(mutateAsync).not.toHaveBeenCalled();
  alert.mock.calls[0]?.[2]?.find((button) => button.text === 'Share with all')?.onPress?.();
  expect(mutateAsync).toHaveBeenCalledWith({ kind: 'default', scope: 'records', shared: true });
});

function refuseUntilConsent(consent: 'gives' | 'fails') {
  const { ConsentNeededError } = jest.requireActual<typeof import('./sharing')>('./sharing');
  let given = false;
  mutateAsync.mockImplementation((change: { kind: string }) => {
    if (change.kind === 'consent') {
      given = consent === 'gives';
      return given ? Promise.resolve() : Promise.reject(new Error('down'));
    }
    return given ? Promise.resolve() : Promise.reject(new ConsentNeededError());
  });
}

it('asks for the consent before the first share, then makes the change', async () => {
  mock(null);
  refuseUntilConsent('gives');
  await render(<PrivacyScreen {...props} />);
  await fireEvent(screen.getByRole('switch', { name: 'Records and streak' }), 'valueChange', true);
  expect(await screen.findByText('Share health data with friends?')).toBeTruthy();
  await fireEvent.press(screen.getByRole('checkbox'));
  await fireEvent.press(screen.getByRole('button', { name: 'Agree and share' }));
  await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ kind: 'consent' }));
  await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(3));
  expect(mutateAsync).toHaveBeenLastCalledWith({ kind: 'default', scope: 'records', shared: true });
});

it('says when the consent could not be given', async () => {
  mock(null);
  refuseUntilConsent('fails');
  await render(<PrivacyScreen {...props} />);
  await fireEvent(screen.getByRole('switch', { name: 'Records and streak' }), 'valueChange', true);
  await screen.findByText('Share health data with friends?');
  await fireEvent.press(screen.getByRole('checkbox'));
  await fireEvent.press(screen.getByRole('button', { name: 'Agree and share' }));
  expect(await screen.findByText('That couldn’t be saved. Try again.')).toBeTruthy();
});

it('keeps both of two quick changes made before the consent', async () => {
  mock(null);
  refuseUntilConsent('gives');
  await render(<PrivacyScreen {...props} />);
  await fireEvent(screen.getByRole('switch', { name: 'Records and streak' }), 'valueChange', true);
  await fireEvent(screen.getByRole('switch', { name: 'Targets' }), 'valueChange', true);
  expect(await screen.findByText('Share health data with friends?')).toBeTruthy();
  await fireEvent.press(screen.getByRole('checkbox'));
  await fireEvent.press(screen.getByRole('button', { name: 'Agree and share' }));
  await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(5));
  expect(mutateAsync.mock.calls.slice(2).map(([change]) => change)).toEqual([
    { kind: 'consent' },
    { kind: 'default', scope: 'records', shared: true },
    { kind: 'default', scope: 'targets', shared: true },
  ]);
});

it('withdraws the consent after asking', async () => {
  mock('2026-12-27T10:00:00Z');
  const alert = jest.spyOn(Alert, 'alert');
  await render(<PrivacyScreen {...props} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Withdraw' }));
  alert.mock.calls[0]?.[2]
    ?.find((button) => button.text === 'Withdraw and stop sharing')
    ?.onPress?.();
  expect(mutateAsync).toHaveBeenCalledWith({ kind: 'withdraw' });
});

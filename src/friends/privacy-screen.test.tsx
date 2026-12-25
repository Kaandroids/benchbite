import { Alert } from 'react-native';

import { fireEvent, render, screen } from '@/test/render';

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

const mutate = jest.fn();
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
  jest.mocked(useChangeSharing).mockReturnValue({ mutate, isPending: false } as never);
}

beforeEach(() => jest.clearAllMocks());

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
  expect(mutate).not.toHaveBeenCalled();
  alert.mock.calls[0]?.[2]?.find((button) => button.text === 'Share with all')?.onPress?.();
  expect(mutate).toHaveBeenCalledWith(
    { kind: 'default', scope: 'records', shared: true },
    expect.anything(),
  );
});

it('asks for the consent before the first share', async () => {
  mock(null);
  mutate.mockImplementation(
    (change: { kind: string }, options?: { onError?: (e: unknown) => void }) => {
      if (change.kind === 'default') {
        const { ConsentNeededError } = jest.requireActual<typeof import('./sharing')>('./sharing');
        options?.onError?.(new ConsentNeededError());
      }
    },
  );
  await render(<PrivacyScreen {...props} />);
  await fireEvent(screen.getByRole('switch', { name: 'Records and streak' }), 'valueChange', true);
  expect(screen.getByText('Share health data with friends?')).toBeTruthy();
});

it('withdraws the consent after asking', async () => {
  mock('2026-12-27T10:00:00Z');
  const alert = jest.spyOn(Alert, 'alert');
  await render(<PrivacyScreen {...props} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Withdraw' }));
  alert.mock.calls[0]?.[2]
    ?.find((button) => button.text === 'Withdraw and stop sharing')
    ?.onPress?.();
  expect(mutate).toHaveBeenCalledWith({ kind: 'withdraw' }, expect.anything());
});

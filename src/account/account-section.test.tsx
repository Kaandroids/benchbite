import { AuthRetryableFetchError } from '@supabase/supabase-js';
import { router } from 'expo-router';
import { Alert, type AlertButton } from 'react-native';

import {
  useIsAccount,
  useSession,
  useSessionUser,
  useUserEmail,
} from '@/providers/session-provider';
import { sessionValue } from '@/test/context-mocks';
import { fireEvent, render, screen, waitFor } from '@/test/render';

import { AccountSection, DeleteAccountButton } from './account-section';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/providers/session-provider', () => ({
  useSession: jest.fn(),
  useSessionUser: jest.fn(),
  useIsAccount: jest.fn(),
  useUserEmail: jest.fn(),
}));

const signOut = jest.fn();

function given(isAccount: boolean, providers = ['email']) {
  const value = sessionValue('user-1', { isAnonymous: !isAccount, signOut });
  if (value.status === 'ready' && isAccount) {
    value.session.user.email = 'kaan@example.com';
    value.session.user.app_metadata = { providers };
  }
  jest.mocked(useSession).mockReturnValue(value);
  jest.mocked(useSessionUser).mockReturnValue(value.status === 'ready' ? value.session.user : null);
  jest.mocked(useIsAccount).mockReturnValue(isAccount);
  jest.mocked(useUserEmail).mockReturnValue(isAccount ? 'kaan@example.com' : undefined);
}

/** Taps the button of the alert shown last that has the given text. */
function tapAlertButton(text: string) {
  const buttons = jest.mocked(Alert.alert).mock.lastCall?.[2] as AlertButton[];
  buttons.find((button) => button.text === text)?.onPress?.();
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  signOut.mockResolvedValue(undefined);
});

describe('AccountSection', () => {
  it('offers a guest to create an account or log in', async () => {
    given(false);
    await render(<AccountSection />);
    expect(screen.getByText('You’re using Benchbite as a guest')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Create an account' }));
    expect(router.push).toHaveBeenCalledWith('/account/create');
    await fireEvent.press(screen.getByRole('button', { name: 'Log in' }));
    expect(router.push).toHaveBeenCalledWith('/account/login');
  });

  it('shows the account and logs out once confirmed', async () => {
    given(true);
    await render(<AccountSection />);
    expect(screen.getByText('kaan@example.com')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Log out' }));
    expect(Alert.alert).toHaveBeenCalledWith('Log out?', expect.any(String), expect.any(Array));
    expect(signOut).not.toHaveBeenCalled();
    tapAlertButton('Log out');
    await waitFor(() => expect(signOut).toHaveBeenCalled());
  });

  it('opens changing the password, for an account only', async () => {
    given(true);
    const { unmount } = await render(<AccountSection />);
    await fireEvent.press(screen.getByRole('button', { name: 'Change password' }));
    expect(router.push).toHaveBeenCalledWith('/account/password');
    await unmount();
    given(false);
    await render(<AccountSection />);
    expect(screen.queryByRole('button', { name: 'Change password' })).not.toBeOnTheScreen();
  });

  it('says an Apple account signs in with Apple, with no password to change', async () => {
    given(true, ['apple']);
    await render(<AccountSection />);
    expect(screen.getByText('Signed in with Apple')).toBeOnTheScreen();
    expect(screen.getByText('No password to change: you log in with Apple.')).toBeOnTheScreen();
    expect(screen.queryByText('Change password')).toBeNull();
  });

  it('keeps the password of an email account that also signed in with Apple', async () => {
    given(true, ['email', 'apple']);
    await render(<AccountSection />);
    expect(screen.getByText('Signed in as')).toBeOnTheScreen();
    expect(screen.getByText('Change password')).toBeOnTheScreen();
  });

  it('says why logging out failed', async () => {
    given(true);
    signOut.mockRejectedValue(new AuthRetryableFetchError('Failed to fetch', 0));
    await render(<AccountSection />);
    await fireEvent.press(screen.getByRole('button', { name: 'Log out' }));
    tapAlertButton('Log out');
    await waitFor(() =>
      expect(Alert.alert).toHaveBeenLastCalledWith(
        'Couldn’t log out',
        'No connection. Check your internet and try again.',
      ),
    );
  });

  it.each([
    [true, 'Delete account'],
    [false, 'Delete my data'],
  ])('opens deleting from its link, as an account: %s', async (isAccount, label) => {
    given(isAccount);
    await render(<DeleteAccountButton />);

    await fireEvent.press(screen.getByRole('button', { name: label }));

    expect(router.push).toHaveBeenCalledWith('/account/delete');
  });
});

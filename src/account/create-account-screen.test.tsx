import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js';
import { isAvailableAsync, signInAsync } from 'expo-apple-authentication';

import { NativeGoogleSignIn } from '@/modules/google-sign-in';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/providers/session-provider';
import { sessionValue } from '@/test/context-mocks';
import { act, fireEvent, render, screen, waitFor } from '@/test/render';

import { CreateAccountScreen } from './create-account-screen';

jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      updateUser: jest.fn(),
      signUp: jest.fn(),
      verifyOtp: jest.fn(),
      linkIdentity: jest.fn(),
      signInWithIdToken: jest.fn(),
    },
  },
}));
jest.mock('expo-apple-authentication', () =>
  jest.requireActual('@/test/expo-apple-authentication'),
);
jest.mock('@/modules/google-sign-in', () => jest.requireActual('@/test/google-sign-in'));
jest.mock('expo-crypto', () => ({
  randomUUID: () => 'raw-nonce',
  digestStringAsync: () => Promise.resolve('hashed-nonce'),
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
}));
// useSessionUser reads the mocked session, as the real one does.
jest.mock('@/providers/session-provider', () => {
  const useSession = jest.fn();
  return {
    useSession,
    useSessionUser: () => {
      const state = useSession();
      return state.status === 'ready' ? state.session.user : null;
    },
  };
});

const auth = jest.mocked(supabase.auth);
const onClose = jest.fn();
const onLogIn = jest.fn();
const onCreated = jest.fn();

function renderScreen() {
  return render(<CreateAccountScreen onClose={onClose} onLogIn={onLogIn} onCreated={onCreated} />);
}

async function fill(email: string, password: string) {
  await fireEvent.changeText(screen.getByLabelText('Email'), email);
  await fireEvent.changeText(screen.getByLabelText('Password'), password);
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useSession).mockReturnValue(sessionValue('guest'));
  auth.updateUser.mockResolvedValue({ data: {}, error: null } as never);
  auth.verifyOtp.mockResolvedValue({ data: {}, error: null } as never);
  auth.linkIdentity.mockResolvedValue({ data: {}, error: null } as never);
  jest.mocked(signInAsync).mockResolvedValue({ identityToken: 'apple-id-token' } as never);
  jest.mocked(NativeGoogleSignIn!.isConfigured).mockReturnValue(true);
  jest.mocked(NativeGoogleSignIn!.signIn).mockResolvedValue('google-id-token');
});

describe('CreateAccountScreen', () => {
  it('turns the button on once the email and a long enough password are in', async () => {
    await renderScreen();
    const button = screen.getByRole('button', { name: 'Create account' });
    expect(button).toBeDisabled();
    await fill('kaan@example.com', 'short');
    expect(button).toBeDisabled();
    await fill('kaan@example.com', 'secret12');
    expect(button).toBeEnabled();
  });

  it('refuses a password over the byte limit before any code is sent', async () => {
    await renderScreen();
    await fill('kaan@example.com', 'ü'.repeat(37));
    expect(screen.getByText('Use a password with at most 72 characters.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Create account' })).toBeDisabled();
  });

  it('asks for the code, then says the account is ready, and reports it after that', async () => {
    await renderScreen();
    await fill(' kaan@example.com ', 'secret12');
    await fireEvent.press(screen.getByRole('button', { name: 'Create account' }));
    expect(
      await screen.findByText('We sent a 6-digit code to kaan@example.com.'),
    ).toBeOnTheScreen();
    expect(auth.updateUser).toHaveBeenCalledWith({
      email: 'kaan@example.com',
      data: { locale: 'en' },
    });
    expect(onCreated).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByLabelText('6-digit code'), '123456');
    expect(await screen.findByText('Your account is ready')).toBeOnTheScreen();
    expect(onCreated).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
    expect(onCreated).toHaveBeenCalled();
  });

  it('keeps what was typed when going back for another email', async () => {
    await renderScreen();
    await fill('kaan@example.com', 'secret12');
    await fireEvent.press(screen.getByRole('button', { name: 'Create account' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Use another email' }));
    expect(screen.getByLabelText('Email')).toHaveProp('value', 'kaan@example.com');
    expect(screen.getByLabelText('Password')).toHaveProp('value', 'secret12');
  });

  it('shows a taken email under the field, with a way to log in instead', async () => {
    auth.updateUser.mockResolvedValue({
      data: {},
      error: new AuthApiError('taken', 422, 'email_exists'),
    } as never);
    await renderScreen();
    await fill('kaan@example.com', 'secret12');
    await fireEvent.press(screen.getByRole('button', { name: 'Create account' }));
    expect(
      await screen.findByText('There’s already an account with this email.'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Log in instead' }));
    expect(onLogIn).toHaveBeenCalled();
    expect(onCreated).not.toHaveBeenCalled();
  });

  it('names the password limit in its error', async () => {
    auth.updateUser.mockResolvedValue({
      data: {},
      error: new AuthApiError('weak', 422, 'weak_password'),
    } as never);
    await renderScreen();
    await fill('kaan@example.com', 'secret12');
    await fireEvent.press(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('Use a password with at least 8 characters.')).toBeOnTheScreen();
  });

  it('shows an error that is not about a field above the button, until the next change', async () => {
    auth.updateUser.mockResolvedValue({
      data: {},
      error: new AuthRetryableFetchError('Failed to fetch', 0),
    } as never);
    await renderScreen();
    await fill('kaan@example.com', 'secret12');
    await fireEvent.press(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No connection. Check your internet and try again.',
    );
    await fireEvent.changeText(screen.getByLabelText('Password'), 'secret123');
    expect(screen.queryByRole('alert')).not.toBeOnTheScreen();
  });

  it('keeps what is being sent, and reports the answer', async () => {
    let answer: (value: unknown) => void = () => {};
    auth.updateUser.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }) as never,
    );
    await renderScreen();
    await fill('kaan@example.com', 'secret12');
    await fireEvent.press(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() => expect(screen.getByLabelText('Password')).toHaveProp('editable', false));
    await fireEvent.changeText(screen.getByLabelText('Password'), 'secret123');
    await act(async () => answer({ data: {}, error: null }));
    expect(screen.getByText('We sent a 6-digit code to kaan@example.com.')).toBeOnTheScreen();
    expect(auth.updateUser).toHaveBeenCalledTimes(1);
  });

  it('closes, and switches to logging in', async () => {
    await renderScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Log in' }));
    expect(onLogIn).toHaveBeenCalled();
  });

  it('makes a guest an account with Apple, keeping their data, and says it is ready', async () => {
    await renderScreen();
    await fireEvent.press(await screen.findByRole('button', { name: 'Continue with Apple' }));
    expect(await screen.findByText('Your account is ready')).toBeOnTheScreen();
    expect(auth.linkIdentity).toHaveBeenCalledWith({
      provider: 'apple',
      token: 'apple-id-token',
      nonce: 'raw-nonce',
    });
  });

  it('offers the account an Apple ID already has, or to stay a guest', async () => {
    auth.linkIdentity.mockResolvedValue({
      data: {},
      error: new AuthApiError('Identity is already linked', 422, 'identity_already_exists'),
    } as never);
    await renderScreen();
    await fireEvent.press(await screen.findByRole('button', { name: 'Continue with Apple' }));
    expect(
      await screen.findByText('Your Apple Account already has a Benchbite account'),
    ).toBeOnTheScreen();
    expect(screen.queryByText(/already belongs to another Benchbite account/)).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Stay a guest' }));
    await waitFor(() =>
      expect(screen.queryByText('Your Apple Account already has a Benchbite account')).toBeNull(),
    );
  });

  it('leaves the screen as it was when Apple’s sheet is closed', async () => {
    jest
      .mocked(signInAsync)
      .mockRejectedValue(Object.assign(new Error('canceled'), { code: 'ERR_REQUEST_CANCELED' }));
    await renderScreen();
    await fireEvent.press(await screen.findByRole('button', { name: 'Continue with Apple' }));
    await waitFor(() => expect(signInAsync).toHaveBeenCalled());
    expect(screen.getByText('Create your account')).toBeOnTheScreen();
    expect(auth.linkIdentity).not.toHaveBeenCalled();
  });

  it('logs in to the account the Apple ID has, from the sheet', async () => {
    auth.linkIdentity.mockResolvedValue({
      data: {},
      error: new AuthApiError('Identity is already linked', 422, 'identity_already_exists'),
    } as never);
    auth.signInWithIdToken.mockResolvedValue({ data: {}, error: null } as never);
    await renderScreen();
    await fireEvent.press(await screen.findByRole('button', { name: 'Continue with Apple' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Sign in with Apple' }));
    await waitFor(() =>
      expect(auth.signInWithIdToken).toHaveBeenCalledWith({
        provider: 'apple',
        token: 'apple-id-token',
        nonce: 'raw-nonce',
      }),
    );
  });

  it('says in the sheet why logging in to that account failed', async () => {
    auth.linkIdentity.mockResolvedValue({
      data: {},
      error: new AuthApiError('Identity is already linked', 422, 'identity_already_exists'),
    } as never);
    auth.signInWithIdToken.mockResolvedValue({
      data: {},
      error: new AuthApiError('Too many requests', 429, 'over_request_rate_limit'),
    } as never);
    await renderScreen();
    await fireEvent.press(await screen.findByRole('button', { name: 'Continue with Apple' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Sign in with Apple' }));
    expect(
      await screen.findByText('Too many tries. Wait a moment and try again.'),
    ).toBeOnTheScreen();
  });

  it('offers no Apple where Sign in with Apple is not available', async () => {
    jest.mocked(isAvailableAsync).mockResolvedValueOnce(false);
    await renderScreen();
    await waitFor(() => expect(isAvailableAsync).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: 'Continue with Apple' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeOnTheScreen();
  });

  it('makes a guest an account with Google, under Apple, keeping their data', async () => {
    await renderScreen();
    await fireEvent.press(await screen.findByRole('button', { name: 'Continue with Google' }));
    expect(await screen.findByText('Your account is ready')).toBeOnTheScreen();
    expect(NativeGoogleSignIn!.signIn).toHaveBeenCalledWith('hashed-nonce');
    expect(auth.linkIdentity).toHaveBeenCalledWith({
      provider: 'google',
      token: 'google-id-token',
      nonce: 'raw-nonce',
    });
  });

  it('offers the account a Google Account already has, and logs in to it with Google', async () => {
    auth.linkIdentity.mockResolvedValue({
      data: {},
      error: new AuthApiError('Identity is already linked', 422, 'identity_already_exists'),
    } as never);
    auth.signInWithIdToken.mockResolvedValue({ data: {}, error: null } as never);
    await renderScreen();
    await fireEvent.press(await screen.findByRole('button', { name: 'Continue with Google' }));
    expect(
      await screen.findByText('Your Google Account already has a Benchbite account'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in with Google' }));
    await waitFor(() =>
      expect(auth.signInWithIdToken).toHaveBeenCalledWith({
        provider: 'google',
        token: 'google-id-token',
        nonce: 'raw-nonce',
      }),
    );
  });

  it('says why continuing with Google failed, and forgets it on trying Apple', async () => {
    jest
      .mocked(signInAsync)
      .mockRejectedValueOnce(
        Object.assign(new Error('canceled'), { code: 'ERR_REQUEST_CANCELED' }),
      );
    auth.linkIdentity.mockResolvedValueOnce({
      data: {},
      error: new AuthApiError('Too many requests', 429, 'over_request_rate_limit'),
    } as never);
    await renderScreen();
    await fireEvent.press(await screen.findByRole('button', { name: 'Continue with Google' }));
    expect(
      await screen.findByText('Too many tries. Wait a moment and try again.'),
    ).toBeOnTheScreen();
    // Apple's sheet is closed, so the form stays: only starting Apple clears Google's error.
    await fireEvent.press(screen.getByRole('button', { name: 'Continue with Apple' }));
    await waitFor(() =>
      expect(screen.queryByText('Too many tries. Wait a moment and try again.')).toBeNull(),
    );
    expect(screen.getByText('Create your account')).toBeOnTheScreen();
  });

  it('offers no Google in a build without its client ids', async () => {
    jest.mocked(NativeGoogleSignIn!.isConfigured).mockReturnValue(false);
    await renderScreen();
    expect(await screen.findByRole('button', { name: 'Continue with Apple' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Continue with Google' })).toBeNull();
  });
});

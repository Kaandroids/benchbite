import { AuthApiError } from '@supabase/supabase-js';
import { signInAsync } from 'expo-apple-authentication';
import { TextInput } from 'react-native';

import { NativeGoogleSignIn } from '@/modules/google-sign-in';
import { supabase } from '@/lib/supabase';
import { act, fireEvent, render, screen, waitFor } from '@/test/render';

import { LogInScreen } from './log-in-screen';

jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      signInWithPassword: jest.fn(),
      resetPasswordForEmail: jest.fn(),
      resend: jest.fn(),
      verifyOtp: jest.fn(),
      updateUser: jest.fn(),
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

const auth = jest.mocked(supabase.auth);
const onClose = jest.fn();
const onCreateAccount = jest.fn();
const WARNING =
  'What you saved as a guest on this phone won’t move to this account. To keep it, create an account instead.';

function renderScreen(leavesGuestData = false) {
  return render(
    <LogInScreen
      onClose={onClose}
      onCreateAccount={onCreateAccount}
      leavesGuestData={leavesGuestData}
    />,
  );
}

async function fill(email: string, password: string) {
  await fireEvent.changeText(screen.getByLabelText('Email'), email);
  await fireEvent.changeText(screen.getByLabelText('Password'), password);
}

beforeEach(() => {
  jest.clearAllMocks();
  auth.signInWithPassword.mockResolvedValue({ data: {}, error: null } as never);
});

describe('LogInScreen', () => {
  it('logs in once both fields are filled in', async () => {
    await renderScreen();
    const button = screen.getByRole('button', { name: 'Log in' });
    expect(button).toBeDisabled();
    await fill('kaan@example.com', 'secret12');
    await fireEvent.press(button);
    expect(auth.signInWithPassword).toHaveBeenCalledWith({
      email: 'kaan@example.com',
      password: 'secret12',
      options: { captchaToken: 'captcha-token' },
    });
  });

  it('moves from the email to the password, and logs in from the password, with return', async () => {
    await renderScreen();
    await fireEvent(screen.getByLabelText('Password'), 'submitEditing');
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
    await fill('kaan@example.com', 'secret12');
    const focus = jest.spyOn(TextInput.prototype, 'focus');
    await fireEvent(screen.getByLabelText('Email'), 'submitEditing');
    expect(focus).toHaveBeenCalledTimes(1);
    focus.mockRestore();
    expect(screen.getByLabelText('Password')).toHaveProp('returnKeyType', 'go');
    await fireEvent(screen.getByLabelText('Password'), 'submitEditing');
    expect(auth.signInWithPassword).toHaveBeenCalledWith({
      email: 'kaan@example.com',
      password: 'secret12',
      options: { captchaToken: 'captcha-token' },
    });
  });

  it('shows why it failed, until the next change', async () => {
    auth.signInWithPassword.mockResolvedValue({
      data: {},
      error: new AuthApiError('Invalid login credentials', 400, 'invalid_credentials'),
    } as never);
    await renderScreen();
    await fill('kaan@example.com', 'wrong12');
    await fireEvent.press(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That email and password don’t match an account.',
    );
    await fireEvent.changeText(screen.getByLabelText('Password'), 'secret12');
    expect(screen.queryByRole('alert')).not.toBeOnTheScreen();
  });

  it('keeps what is being sent, and shows its error', async () => {
    let answer: (value: unknown) => void = () => {};
    auth.signInWithPassword.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }) as never,
    );
    await renderScreen();
    await fill('kaan@example.com', 'wrong12');
    await fireEvent.press(screen.getByRole('button', { name: 'Log in' }));
    await waitFor(() => expect(screen.getByLabelText('Password')).toHaveProp('editable', false));
    await fireEvent.changeText(screen.getByLabelText('Password'), 'secret12');
    await act(async () =>
      answer({
        data: {},
        error: new AuthApiError('Invalid login credentials', 400, 'invalid_credentials'),
      }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That email and password don’t match an account.',
    );
  });

  describe('with an email address nobody confirmed', () => {
    beforeEach(async () => {
      auth.signInWithPassword.mockResolvedValue({
        data: {},
        error: new AuthApiError('not confirmed', 400, 'email_not_confirmed'),
      } as never);
      auth.resend.mockResolvedValue({ data: {}, error: null } as never);
      auth.verifyOtp.mockResolvedValue({ data: {}, error: null } as never);
      auth.updateUser.mockResolvedValue({ data: {}, error: null } as never);
      await renderScreen();
      await fill(' kaan@example.com ', 'secret12');
      await fireEvent.press(screen.getByRole('button', { name: 'Log in' }));
    });

    it('sends a code and asks for it', async () => {
      expect(
        await screen.findByText('We sent a 6-digit code to kaan@example.com.'),
      ).toBeOnTheScreen();
      await waitFor(() =>
        expect(auth.resend).toHaveBeenCalledWith({
          email: 'kaan@example.com',
          type: 'signup',
          options: { captchaToken: 'captcha-token' },
        }),
      );
      await fireEvent.changeText(screen.getByLabelText('6-digit code'), '123456');
      await waitFor(() =>
        expect(auth.verifyOtp).toHaveBeenCalledWith({
          email: 'kaan@example.com',
          token: '123456',
          type: 'signup',
        }),
      );
    });

    it('goes back to the form', async () => {
      await fireEvent.press(await screen.findByRole('button', { name: 'Use another email' }));
      expect(screen.getByLabelText('Email')).toHaveProp('value', ' kaan@example.com ');
    });
  });

  it('opens the reset of a forgotten password with the email typed so far', async () => {
    auth.resetPasswordForEmail.mockResolvedValue({ data: {}, error: null } as never);
    await renderScreen(true);
    await fireEvent.changeText(screen.getByLabelText('Email'), 'kaan@example.com');
    await fireEvent.press(screen.getByRole('button', { name: 'Forgot your password?' }));
    expect(screen.getByText('Reset your password')).toBeOnTheScreen();
    expect(screen.getByLabelText('Email')).toHaveProp('value', 'kaan@example.com');
    expect(screen.getByText(WARNING)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByText('Welcome back. Your plan and workouts are waiting.')).toBeOnTheScreen();
  });

  it('warns a guest with data that it stays behind', async () => {
    await renderScreen(true);
    expect(screen.getByText(WARNING)).toBeOnTheScreen();
  });

  it('does not warn without guest data', async () => {
    await renderScreen();
    expect(screen.queryByText(WARNING)).not.toBeOnTheScreen();
  });

  it('closes, and switches to creating an account', async () => {
    await renderScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Create one' }));
    expect(onCreateAccount).toHaveBeenCalled();
  });

  it('logs in with Apple, a guest too, without linking', async () => {
    jest.mocked(signInAsync).mockResolvedValue({ identityToken: 'apple-id-token' } as never);
    auth.signInWithIdToken.mockResolvedValue({ data: {}, error: null } as never);
    await render(<LogInScreen onClose={jest.fn()} onCreateAccount={jest.fn()} leavesGuestData />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Sign in with Apple' }));
    await waitFor(() =>
      expect(auth.signInWithIdToken).toHaveBeenCalledWith({
        provider: 'apple',
        token: 'apple-id-token',
        nonce: 'raw-nonce',
      }),
    );
    expect(auth.linkIdentity).not.toHaveBeenCalled();
  });

  it('starts no email login with return while an Apple login is running', async () => {
    jest.mocked(signInAsync).mockResolvedValue({ identityToken: 'apple-id-token' } as never);
    auth.signInWithIdToken.mockReturnValue(new Promise(() => {}) as never);
    await renderScreen();
    await fill('kaan@example.com', 'secret12');
    await fireEvent.press(await screen.findByRole('button', { name: 'Sign in with Apple' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Log in' })).toBeDisabled());
    await fireEvent(screen.getByLabelText('Password'), 'submitEditing');
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it('says why logging in with Apple failed', async () => {
    jest.mocked(signInAsync).mockResolvedValue({ identityToken: 'apple-id-token' } as never);
    auth.signInWithIdToken.mockResolvedValue({
      data: {},
      error: new AuthApiError('Too many requests', 429, 'over_request_rate_limit'),
    } as never);
    await renderScreen();
    await fireEvent.press(await screen.findByRole('button', { name: 'Sign in with Apple' }));
    expect(
      await screen.findByText('Too many tries. Wait a moment and try again.'),
    ).toBeOnTheScreen();
  });

  it('logs in with Google, a guest too, without linking', async () => {
    jest.mocked(NativeGoogleSignIn!.signIn).mockResolvedValue('google-id-token');
    auth.signInWithIdToken.mockResolvedValue({ data: {}, error: null } as never);
    await render(<LogInScreen onClose={jest.fn()} onCreateAccount={jest.fn()} leavesGuestData />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Sign in with Google' }));
    await waitFor(() =>
      expect(auth.signInWithIdToken).toHaveBeenCalledWith({
        provider: 'google',
        token: 'google-id-token',
        nonce: 'raw-nonce',
      }),
    );
    expect(auth.linkIdentity).not.toHaveBeenCalled();
  });

  it('forgets why logging in with Google failed on trying Apple', async () => {
    jest.mocked(NativeGoogleSignIn!.signIn).mockResolvedValue('google-id-token');
    auth.signInWithIdToken.mockResolvedValue({
      data: {},
      error: new AuthApiError('Too many requests', 429, 'over_request_rate_limit'),
    } as never);
    jest
      .mocked(signInAsync)
      .mockRejectedValueOnce(
        Object.assign(new Error('canceled'), { code: 'ERR_REQUEST_CANCELED' }),
      );
    await renderScreen();
    await fireEvent.press(await screen.findByRole('button', { name: 'Sign in with Google' }));
    expect(
      await screen.findByText('Too many tries. Wait a moment and try again.'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in with Apple' }));
    await waitFor(() =>
      expect(screen.queryByText('Too many tries. Wait a moment and try again.')).toBeNull(),
    );
  });
});

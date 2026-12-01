import { AuthApiError } from '@supabase/supabase-js';

import { supabase } from '@/lib/supabase';
import { useIsAccount, useSessionUser, useUserEmail } from '@/providers/session-provider';
import { fireEvent, render, screen, waitFor } from '@/test/render';

import { AddPasswordScreen } from './add-password-screen';

jest.mock('@/lib/supabase', () => ({
  supabase: { auth: { updateUser: jest.fn(), reauthenticate: jest.fn() } },
}));
jest.mock('@/providers/session-provider', () => ({
  useUserEmail: jest.fn(),
  useIsAccount: jest.fn(),
  useSessionUser: jest.fn(),
}));

const auth = jest.mocked(supabase.auth);
const onBack = jest.fn();
const onAdded = jest.fn();
const RELAY = 'x7k2p9q4mz@privaterelay.appleid.com';

const renderScreen = () => render(<AddPasswordScreen onBack={onBack} onAdded={onAdded} />);
const save = () => fireEvent.press(screen.getByRole('button', { name: 'Save password' }));

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useUserEmail).mockReturnValue(RELAY);
  jest.mocked(useIsAccount).mockReturnValue(true);
  jest.mocked(useSessionUser).mockReturnValue({ id: 'user-1' } as never);
  auth.updateUser.mockResolvedValue({ data: {}, error: null } as never);
  auth.reauthenticate.mockResolvedValue({ data: {}, error: null } as never);
});

describe('AddPasswordScreen', () => {
  it('shows the Apple relay address to log in with, and saves the password at once', async () => {
    await renderScreen();
    expect(screen.getByDisplayValue(RELAY)).toBeOnTheScreen();
    expect(screen.getByText(/Apple made this address for you/)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Save password' })).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('New password'), 'benchbite1');
    await save();
    await waitFor(() => expect(onAdded).toHaveBeenCalled());
    expect(auth.updateUser).toHaveBeenCalledWith({ password: 'benchbite1' });
    expect(auth.reauthenticate).not.toHaveBeenCalled();
  });

  it('says nothing of a relay for an address of the person’s own', async () => {
    jest.mocked(useUserEmail).mockReturnValue('kaan@gmail.com');
    await renderScreen();
    expect(screen.queryByText(/Apple made this address for you/)).toBeNull();
  });

  it('asks for the code Auth sends in an older session, and saves the password with it', async () => {
    auth.updateUser.mockResolvedValueOnce({
      data: {},
      error: new AuthApiError(
        'Password update requires reauthentication',
        400,
        'reauthentication_needed',
      ),
    } as never);
    await renderScreen();
    await fireEvent.changeText(screen.getByLabelText('New password'), 'benchbite1');
    await save();
    expect(await screen.findByText(/we sent a 6-digit code to/)).toBeOnTheScreen();
    expect(auth.reauthenticate).toHaveBeenCalledTimes(1);
    expect(onAdded).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByLabelText('6-digit code'), '486935');
    await waitFor(() => expect(onAdded).toHaveBeenCalled());
    expect(auth.updateUser).toHaveBeenLastCalledWith({ password: 'benchbite1', nonce: '486935' });
  });

  it('says a wrong code is wrong, and has it typed anew', async () => {
    auth.updateUser
      .mockResolvedValueOnce({
        data: {},
        error: new AuthApiError('reauth', 400, 'reauthentication_needed'),
      } as never)
      .mockResolvedValueOnce({
        data: {},
        error: new AuthApiError(
          'Nonce has expired or is invalid',
          422,
          'reauthentication_not_valid',
        ),
      } as never);
    await renderScreen();
    await fireEvent.changeText(screen.getByLabelText('New password'), 'benchbite1');
    await save();
    await fireEvent.changeText(await screen.findByLabelText('6-digit code'), '000000');
    expect(
      await screen.findByText(
        'That code isn’t right, or it has expired. Try again, or send a new one.',
      ),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText('6-digit code')).toHaveDisplayValue('');
    expect(onAdded).not.toHaveBeenCalled();
  });

  it('says why the password was refused, under the field', async () => {
    auth.updateUser.mockResolvedValueOnce({
      data: {},
      error: new AuthApiError('Password is known to be weak', 422, 'weak_password'),
    } as never);
    await renderScreen();
    await fireEvent.changeText(screen.getByLabelText('New password'), 'password1');
    await save();
    expect(await screen.findByText('Use a password with at least 8 characters.')).toBeOnTheScreen();
    expect(onAdded).not.toHaveBeenCalled();
  });
});

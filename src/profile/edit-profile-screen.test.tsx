import { useIsAccount } from '@/providers/session-provider';
import { fireEvent, render, screen } from '@/test/render';

import { useDisplayName } from './display-name';
import { EditProfileScreen } from './edit-profile-screen';
import {
  useProfilePhotoUrl,
  useSaveProfile,
  useSocialProfile,
  useUsernameCheck,
  UsernameTakenError,
} from './social-profile';

jest.mock('@/providers/session-provider', () => ({ useIsAccount: jest.fn() }));
jest.mock('./display-name', () => ({
  ...jest.requireActual<object>('./display-name'),
  useDisplayName: jest.fn(),
}));
jest.mock('./social-profile', () => ({
  ...jest.requireActual<object>('./social-profile'),
  useSocialProfile: jest.fn(),
  useUsernameCheck: jest.fn(),
  useProfilePhotoUrl: jest.fn(),
  useSaveProfile: jest.fn(),
}));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/lib/photos', () => ({ pickSquarePhoto: jest.fn() }));

const mutate = jest.fn();
const onBack = jest.fn();
const onCreateAccount = jest.fn();

function mockScreen({
  account = true,
  check = 'available' as const,
  error = null as unknown,
  variables = undefined as unknown,
}: {
  account?: boolean;
  check?: 'available' | 'taken' | 'invalid';
  error?: unknown;
  variables?: unknown;
} = {}) {
  jest.mocked(useIsAccount).mockReturnValue(account);
  jest.mocked(useDisplayName).mockReturnValue({ data: 'Kaan' } as never);
  jest.mocked(useSocialProfile).mockReturnValue({
    data: { username: 'kaan', about: 'Training', photoPath: null },
  } as never);
  jest.mocked(useUsernameCheck).mockReturnValue(check);
  jest.mocked(useProfilePhotoUrl).mockReturnValue(null);
  jest.mocked(useSaveProfile).mockReturnValue({
    mutate,
    isPending: false,
    isError: error !== null,
    error,
    variables,
  } as never);
}

async function renderScreen() {
  await render(<EditProfileScreen onBack={onBack} onCreateAccount={onCreateAccount} />);
}

describe('EditProfileScreen', () => {
  beforeEach(() => jest.clearAllMocks());

  it('saves the name, username and about text as typed', async () => {
    mockScreen();
    await renderScreen();
    await fireEvent.changeText(screen.getByLabelText('Username'), ' @Kaan.K ');
    await fireEvent.changeText(screen.getByLabelText('About you'), ' Cutting to 90 kg ');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(mutate).toHaveBeenCalledWith(
      {
        name: 'Kaan',
        social: { username: 'kaan.k', about: 'Cutting to 90 kg', photo: { kind: 'keep' } },
      },
      { onSuccess: onBack },
    );
  });

  it('counts the about text against its limit', async () => {
    mockScreen();
    await renderScreen();
    expect(screen.getByText('8 / 150')).toBeTruthy();
  });

  it('does not save a username that is taken, and says so', async () => {
    mockScreen({ check: 'taken' });
    await renderScreen();
    expect(screen.getByText('Taken. Try another.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(mutate).not.toHaveBeenCalled();
  });

  it('says a username was taken as it was saved', async () => {
    mockScreen({ error: new UsernameTakenError(), variables: { social: { username: 'kaan' } } });
    await renderScreen();
    expect(screen.getByText('Taken. Try another.')).toBeTruthy();
    expect(screen.queryByText('Couldn’t save your profile. Try again.')).toBeNull();
  });

  it('saves again once a username taken as it was saved is changed', async () => {
    mockScreen({ error: new UsernameTakenError(), variables: { social: { username: 'kaan' } } });
    await renderScreen();
    await fireEvent.changeText(screen.getByLabelText('Username'), 'kaan2');
    expect(screen.queryByText('Taken. Try another.')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(mutate).toHaveBeenCalledWith(
      expect.objectContaining({ social: expect.objectContaining({ username: 'kaan2' }) }),
      expect.anything(),
    );
  });

  it('removes the photo through the photo menu', async () => {
    mockScreen();
    jest.mocked(useSocialProfile).mockReturnValue({
      data: { username: 'kaan', about: null, photoPath: 'u/p.jpg' },
    } as never);
    await renderScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Change photo' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Remove photo' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(mutate).toHaveBeenCalledWith(
      expect.objectContaining({ social: expect.objectContaining({ photo: { kind: 'remove' } }) }),
      expect.anything(),
    );
  });

  it('lets a guest change only the name, and offers an account', async () => {
    mockScreen({ account: false });
    await renderScreen();
    expect(screen.queryByLabelText('Username')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Change photo' })).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Name'), 'Kaan K');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(mutate).toHaveBeenCalledWith({ name: 'Kaan K', social: undefined }, expect.anything());
    await fireEvent.press(screen.getByRole('button', { name: 'Create a free account' }));
    expect(onCreateAccount).toHaveBeenCalled();
  });

  it('offers to try again when the profile cannot load', async () => {
    mockScreen();
    const refetch = jest.fn();
    jest.mocked(useDisplayName).mockReturnValue({
      data: undefined,
      isError: true,
      isPending: false,
      isFetching: false,
      refetch,
    } as never);
    await renderScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(refetch).toHaveBeenCalled();
  });
});

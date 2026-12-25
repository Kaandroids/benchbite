import { router } from 'expo-router';

import { useDisplayName } from '@/profile/display-name';
import { useProfilePhotoUrl, useSocialProfile } from '@/profile/social-profile';
import { fireEvent, render, screen } from '@/test/render';

import { ProfileSection } from './profile-section';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/profile/display-name', () => ({ useDisplayName: jest.fn() }));
jest.mock('@/profile/social-profile', () => ({
  useSocialProfile: jest.fn(),
  useProfilePhotoUrl: jest.fn(),
}));

function mockProfile(name: string | null, username: string | null) {
  jest.mocked(useDisplayName).mockReturnValue({ data: name } as never);
  jest
    .mocked(useSocialProfile)
    .mockReturnValue({ data: { username, about: null, photoPath: null } } as never);
  jest.mocked(useProfilePhotoUrl).mockReturnValue(null);
}

describe('ProfileSection', () => {
  beforeEach(() => jest.clearAllMocks());

  it('shows the name, the initials and the username, and opens Edit profile', async () => {
    mockProfile('Kaan Kara', 'kaan');
    await render(<ProfileSection />);
    expect(screen.getByText('KK', { includeHiddenElements: true })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Kaan Kara, @kaan · Edit profile' }));
    expect(router.push).toHaveBeenCalledWith('/profile');
  });

  it('asks to edit the profile when there is no name or username yet', async () => {
    mockProfile(null, null);
    await render(<ProfileSection />);
    expect(screen.getByRole('button', { name: 'Your profile, Edit profile' })).toBeTruthy();
  });
});

import { router } from 'expo-router';

import { fireEvent, render, screen, waitFor } from '@/test/render';

import { RestoreLink } from './get-premium';
import { restore } from './revenuecat';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/providers/session-provider', () => ({
  useUserId: () => 'guest-1',
  useIsAccount: () => false,
}));
jest.mock('./revenuecat', () => ({ purchasesKey: () => 'appl_test', restore: jest.fn() }));

describe('RestoreLink', () => {
  it('asks a guest for an account before restoring', async () => {
    await render(<RestoreLink />);
    await fireEvent.press(screen.getByRole('button', { name: 'Restore purchases' }));
    expect(screen.getByText('First, keep your progress safe')).toBeOnTheScreen();
    expect(restore).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/account/create'));
  });
});

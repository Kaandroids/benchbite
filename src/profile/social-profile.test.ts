import { preparePhoto } from '@/lib/photos';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/providers/session-provider';
import { act, createTestQueryClient, renderHook, waitFor } from '@/test/render';

import {
  aboutOf,
  isValidUsername,
  useSaveProfile,
  useUsernameCheck,
  UsernameTakenError,
  usernameOf,
  type SocialProfile,
} from './social-profile';

jest.mock('@/lib/supabase', () => ({
  supabase: { from: jest.fn(), rpc: jest.fn(), storage: { from: jest.fn() } },
}));
jest.mock('@/lib/photos', () => ({ preparePhoto: jest.fn() }));
jest.mock('@/lib/reporting', () => ({ reportError: jest.fn() }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'new-uuid' }));
jest.mock('@/providers/session-provider', () => ({
  useSession: jest.fn(),
  useIsAccount: () => true,
}));

const USER = '00000000-0000-0000-0000-00000000000a';

describe('usernameOf', () => {
  it('saves the username in lower case, without an @ or spaces', () => {
    expect(usernameOf(' @Kaan.K ')).toBe('kaan.k');
  });

  it('saves none for nothing', () => {
    expect(usernameOf('  ')).toBeNull();
    expect(usernameOf('@')).toBeNull();
  });
});

describe('isValidUsername', () => {
  it('takes 3 to 20 letters, digits, _ and .', () => {
    expect(isValidUsername('kaan_k.92')).toBe(true);
    expect(isValidUsername('ka')).toBe(false);
    expect(isValidUsername('a'.repeat(21))).toBe(false);
    expect(isValidUsername('kaan-k')).toBe(false);
    expect(isValidUsername('kağan')).toBe(false);
  });

  it('refuses a dot at either end or two in a row', () => {
    expect(isValidUsername('.kaan')).toBe(false);
    expect(isValidUsername('kaan.')).toBe(false);
    expect(isValidUsername('ka..an')).toBe(false);
  });
});

describe('aboutOf', () => {
  it('keeps line breaks and turns other control characters into spaces', () => {
    expect(aboutOf(' Training\n4 days\ta week ')).toBe('Training\n4 days a week');
  });

  it('saves none for nothing but spaces', () => {
    expect(aboutOf(' \n ')).toBeNull();
  });
});

describe('useSaveProfile', () => {
  const upsert = jest.fn();
  const eq = jest.fn();
  const upload = jest.fn();
  const remove = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(useSession).mockReturnValue({
      status: 'ready',
      session: { user: { id: USER } },
    } as never);
    upsert.mockResolvedValue({ error: null });
    eq.mockResolvedValue({ error: null });
    upload.mockResolvedValue({ error: null });
    remove.mockResolvedValue({ error: null });
    jest
      .mocked(supabase.from)
      .mockImplementation(((table: string) =>
        table === 'social_profiles' ? { upsert } : { update: () => ({ eq }) }) as never);
    jest.mocked(supabase.storage.from).mockReturnValue({ upload, remove } as never);
    jest.mocked(preparePhoto).mockResolvedValue({ mimeType: 'image/jpeg', data: 'AAAA' });
  });

  const saved: { name: string | null; social: SocialProfile } = {
    name: 'Kaan',
    social: { username: 'kaan', about: null, photoPath: `${USER}/old.jpg` },
  };

  it('uploads a new photo, saves the profile and removes the old photo', async () => {
    const { result } = await renderHook(() => useSaveProfile(saved));
    await act(() =>
      result.current.mutateAsync({
        name: 'Kaan',
        social: { username: 'kaan', about: 'Hi', photo: { kind: 'new', uri: 'file:///p.jpg' } },
      }),
    );
    expect(upload).toHaveBeenCalledWith(`${USER}/new-uuid.jpg`, expect.anything(), {
      contentType: 'image/jpeg',
    });
    expect(upsert).toHaveBeenCalledWith(
      { username: 'kaan', about: 'Hi', photo_path: `${USER}/new-uuid.jpg` },
      { onConflict: 'user_id' },
    );
    expect(remove).toHaveBeenCalledWith([`${USER}/old.jpg`]);
    // The name did not change, so it is not saved again.
    expect(eq).not.toHaveBeenCalled();
  });

  it('removes the photo and saves a new name', async () => {
    const { result } = await renderHook(() => useSaveProfile(saved));
    await act(() =>
      result.current.mutateAsync({
        name: 'Kaan K',
        social: { username: 'kaan', about: null, photo: { kind: 'remove' } },
      }),
    );
    expect(upsert).toHaveBeenCalledWith(
      { username: 'kaan', about: null, photo_path: null },
      { onConflict: 'user_id' },
    );
    expect(remove).toHaveBeenCalledWith([`${USER}/old.jpg`]);
    expect(eq).toHaveBeenCalledWith('user_id', USER);
  });

  it('says a username taken in between, and removes the photo it uploaded', async () => {
    upsert.mockResolvedValue({ error: { code: '23505', message: 'duplicate' } });
    const { result } = await renderHook(() => useSaveProfile(saved));
    let failure: unknown;
    await act(async () => {
      failure = await result.current
        .mutateAsync({
          name: 'Kaan',
          social: { username: 'elif', about: null, photo: { kind: 'new', uri: 'file:///p.jpg' } },
        })
        .catch((error: unknown) => error);
    });
    expect(failure).toBeInstanceOf(UsernameTakenError);
    expect(remove).toHaveBeenCalledWith([`${USER}/new-uuid.jpg`]);
    expect(remove).not.toHaveBeenCalledWith([`${USER}/old.jpg`]);
  });

  it('reads the profile again when part of a save failed', async () => {
    eq.mockResolvedValue({ error: { message: 'down' } });
    const queryClient = createTestQueryClient();
    const invalidate = jest.spyOn(queryClient, 'invalidateQueries');
    const { result } = await renderHook(() => useSaveProfile(saved), { queryClient });
    await act(async () => {
      await result.current
        .mutateAsync({
          name: 'Kaan K',
          social: { username: 'kaan', about: null, photo: { kind: 'keep' } },
        })
        .catch(() => undefined);
    });
    expect(upsert).toHaveBeenCalled();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['profile', 'social'] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['profile', 'display-name'] });
  });

  it('saves only the name of a guest', async () => {
    const { result } = await renderHook(() => useSaveProfile({ name: null, social: saved.social }));
    await act(() => result.current.mutateAsync({ name: 'Kaan' }));
    expect(upsert).not.toHaveBeenCalled();
    expect(eq).toHaveBeenCalledWith('user_id', USER);
  });
});

describe('useUsernameCheck', () => {
  it('says whether a typed username is free', async () => {
    jest.mocked(supabase.rpc).mockResolvedValue({ data: false, error: null } as never);
    const { result } = await renderHook(() => useUsernameCheck('elif', 'kaan'));
    await waitFor(() => expect(result.current).toBe('taken'));
    expect(supabase.rpc).toHaveBeenCalledWith('username_available', { username: 'elif' });
  });

  it('needs no check for the username saved', async () => {
    const { result } = await renderHook(() => useUsernameCheck('kaan', 'kaan'));
    expect(result.current).toBe('available');
  });

  it('lets saving go ahead when the check fails', async () => {
    jest
      .mocked(supabase.rpc)
      .mockResolvedValue({ data: null, error: { message: 'offline' } } as never);
    const { result } = await renderHook(() => useUsernameCheck('elif', 'kaan'));
    await waitFor(() => expect(result.current).toBe('unchecked'));
  });

  it('keeps a username known to be taken when a later check fails', async () => {
    jest
      .mocked(supabase.rpc)
      .mockResolvedValueOnce({ data: false, error: null } as never)
      .mockResolvedValue({ data: null, error: { message: 'offline' } } as never);
    const queryClient = createTestQueryClient();
    const { result } = await renderHook(() => useUsernameCheck('elif', 'kaan'), { queryClient });
    await waitFor(() => expect(result.current).toBe('taken'));
    await act(() => queryClient.refetchQueries({ queryKey: ['profile', 'username-available'] }));
    await waitFor(() =>
      expect(queryClient.getQueryState(['profile', 'username-available', 'elif'])?.status).toBe(
        'error',
      ),
    );
    // The hook draws again with the failed check before it is asked.
    await act(async () => {});
    expect(result.current).toBe('taken');
  });
});

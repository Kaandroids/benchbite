// The profile friends see (#973, ADR 0236): a username, a line about the user and a photo, beside
// the name of profiles.display_name. Only users with an account have one; a guest changes the name
// alone.
import { fromBase64 } from '@shared/base64_bytes';
import { PROFILE_PHOTOS_BUCKET } from '@shared/profile_photos';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { useEffect, useState } from 'react';

import { preparePhoto } from '@/lib/photos';
import { reportError } from '@/lib/reporting';
import { supabase } from '@/lib/supabase';
import { useIsAccount, useSession } from '@/providers/session-provider';

import { DISPLAY_NAME_KEY } from './display-name';

/** The longest about text `social_profiles.about` accepts. */
export const MAX_ABOUT_LENGTH = 150;
/** The longest username `social_profiles.username` accepts. */
export const MAX_USERNAME_LENGTH = 20;

const QUERY_KEY = ['profile', 'social'];
/** How long typing pauses before a username is checked, in milliseconds. */
const CHECK_AFTER = 400;
/** A signed URL lasts an hour; it is asked for again a little before it runs out. */
const SIGNED_SECONDS = 3600;

export type SocialProfile = {
  username: string | null;
  about: string | null;
  photoPath: string | null;
};

/** The profile of a user who has not made one. */
export const EMPTY_SOCIAL_PROFILE: SocialProfile = { username: null, about: null, photoPath: null };

/** The username to save for what was typed: lower case, without an "@" or spaces, or none. */
export function usernameOf(text: string): string | null {
  const username = text.trim().replace(/^@/, '').toLowerCase();
  return username === '' ? null : username;
}

/** Whether a username is one the column accepts, as its check in the migration says. */
export function isValidUsername(username: string): boolean {
  return /^[a-z0-9_.]{3,20}$/.test(username) && !/^\.|\.$|\.\./.test(username);
}

/**
 * The about text to save for what was typed: without the spaces around it, or none if nothing is
 * left. Line breaks stay; other control characters, which the column refuses, become spaces.
 */
export function aboutOf(text: string): string | null {
  const about = text.replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ').trim();
  return about === '' ? null : about;
}

/** The signed-in user's social profile, empty for a guest or before they made one. */
export function useSocialProfile() {
  const isAccount = useIsAccount();
  return useQuery({
    queryKey: QUERY_KEY,
    queryFn: async (): Promise<SocialProfile> => {
      const { data, error } = await supabase
        .from('social_profiles')
        .select('username, about, photo_path')
        .maybeSingle();
      if (error) {
        throw error;
      }
      return data
        ? { username: data.username, about: data.about, photoPath: data.photo_path }
        : EMPTY_SOCIAL_PROFILE;
    },
    enabled: isAccount,
  });
}

/**
 * Whether a username can be saved. `unchecked` when the check failed, as offline: saving still
 * goes ahead, and the unique index refuses a username that is taken.
 */
export type UsernameCheck = 'none' | 'invalid' | 'checking' | 'available' | 'taken' | 'unchecked';

/**
 * Whether a typed username can be saved: checked once typing pauses. The user's own username, as
 * saved, needs no check.
 */
export function useUsernameCheck(username: string | null, saved: string | null): UsernameCheck {
  const [settled, setSettled] = useState(username);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(username), CHECK_AFTER);
    return () => clearTimeout(timer);
  }, [username]);

  const valid = username !== null && isValidUsername(username);
  const needsCheck = valid && username !== saved;
  const check = useQuery({
    queryKey: ['profile', 'username-available', settled],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('username_available', {
        username: settled ?? '',
      });
      if (error) {
        throw error;
      }
      return data;
    },
    enabled: needsCheck && settled === username,
    staleTime: 30_000,
  });

  if (username === null) {
    return 'none';
  }
  if (!valid) {
    return 'invalid';
  }
  if (!needsCheck) {
    return 'available';
  }
  // A check that failed to refresh keeps what it knew.
  if (settled === username && check.isError && check.data === undefined) {
    return 'unchecked';
  }
  if (settled !== username || check.data === undefined) {
    return 'checking';
  }
  return check.data ? 'available' : 'taken';
}

/** The signed URL to show a profile photo by, while it loads none. */
export function useProfilePhotoUrl(path: string | null): string | null {
  const signed = useQuery({
    queryKey: ['profile', 'photo', path],
    queryFn: async () => {
      const { data, error } = await supabase.storage
        .from(PROFILE_PHOTOS_BUCKET)
        .createSignedUrl(path ?? '', SIGNED_SECONDS);
      if (error) {
        throw error;
      }
      return data.signedUrl;
    },
    enabled: path !== null,
    staleTime: (SIGNED_SECONDS - 600) * 1000,
  });
  return path === null ? null : (signed.data ?? null);
}

/** What happens to the photo when the profile is saved. */
export type PhotoChange = { kind: 'keep' } | { kind: 'remove' } | { kind: 'new'; uri: string };

export type ProfileChanges = {
  /** The name to greet with and show friends; null removes it. */
  name: string | null;
  /** Leave out for a guest, who has no social profile. */
  social?: { username: string | null; about: string | null; photo: PhotoChange };
};

/** The username the profile was saved with is taken: someone chose it in between. */
export class UsernameTakenError extends Error {
  constructor() {
    super('The username is taken');
    this.name = 'UsernameTakenError';
  }
}

/** Saves the name and, for an account, the social profile with its photo. */
export function useSaveProfile(saved: { name: string | null; social: SocialProfile }) {
  const queryClient = useQueryClient();
  const session = useSession();
  return useMutation({
    meta: { where: 'Could not save the profile' },
    mutationFn: async ({ name, social }: ProfileChanges) => {
      if (session.status !== 'ready') {
        throw new Error('Not signed in');
      }
      const userId = session.session.user.id;
      let next = saved.social;
      if (social) {
        next = await saveSocial(userId, saved.social, social);
      }
      if (name !== saved.name) {
        const { error } = await supabase
          .from('profiles')
          .update({ display_name: name })
          .eq('user_id', userId);
        if (error) {
          throw error;
        }
      }
      return { name, social: next };
    },
    onSuccess: ({ name, social }) => {
      queryClient.setQueryData(DISPLAY_NAME_KEY, name);
      queryClient.setQueryData(QUERY_KEY, social);
    },
    // Part of a save may have gone through, as the profile before the name: what is saved is read
    // again, so that a second try starts from it and uploads no photo twice.
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: DISPLAY_NAME_KEY });
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
  });
}

async function saveSocial(
  userId: string,
  saved: SocialProfile,
  { username, about, photo }: NonNullable<ProfileChanges['social']>,
): Promise<SocialProfile> {
  const uploaded = photo.kind === 'new' ? await uploadPhoto(userId, photo.uri) : null;
  const photoPath = photo.kind === 'keep' ? saved.photoPath : uploaded;
  const { error } = await supabase
    .from('social_profiles')
    .upsert({ username, about, photo_path: photoPath }, { onConflict: 'user_id' });
  if (error) {
    if (uploaded) {
      await removePhoto(uploaded);
    }
    throw error.code === '23505' ? new UsernameTakenError() : error;
  }
  if (photo.kind !== 'keep' && saved.photoPath) {
    await removePhoto(saved.photoPath);
  }
  return { username, about, photoPath };
}

/** Scales a local photo down and uploads it to the user's folder. Resolves to its path. */
async function uploadPhoto(userId: string, uri: string): Promise<string> {
  const { data } = await preparePhoto(uri);
  const path = `${userId}/${randomUUID()}.jpg`;
  const { error } = await supabase.storage
    .from(PROFILE_PHOTOS_BUCKET)
    .upload(path, fromBase64(data), { contentType: 'image/jpeg' });
  if (error) {
    throw error;
  }
  return path;
}

/**
 * Removes a photo the profile no longer names. A photo left behind is only tidying, removed with
 * the account at the latest, so a failure here fails nothing.
 */
async function removePhoto(path: string) {
  const { error } = await supabase.storage.from(PROFILE_PHOTOS_BUCKET).remove([path]);
  if (error) {
    reportError('Could not remove a profile photo', error);
  }
}

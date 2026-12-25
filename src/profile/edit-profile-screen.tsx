import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { allLoaded, LoadState } from '@/components/load-state';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FieldLabel, useFieldStyle } from '@/components/ui/field';
import { Icon } from '@/components/ui/icon';
import { IconTile } from '@/components/ui/icon-tile';
import { KeyboardAvoiding } from '@/components/ui/keyboard-avoiding';
import { Note } from '@/components/ui/note';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextLink } from '@/components/ui/text-link';
import { useIsAccount } from '@/providers/session-provider';
import { typography, useTheme, type ColorTokens } from '@/theme';

import { displayNameOf, useDisplayName } from './display-name';
import { NameField } from './name-field';
import { PhotoMenu } from './photo-menu';
import { ProfileAvatar } from './profile-avatar';
import {
  aboutOf,
  MAX_ABOUT_LENGTH,
  MAX_USERNAME_LENGTH,
  useProfilePhotoUrl,
  usernameOf,
  UsernameTakenError,
  useSaveProfile,
  useSocialProfile,
  useUsernameCheck,
  type PhotoChange,
  type SocialProfile,
  type UsernameCheck,
} from './social-profile';

const PHOTO_SIZE = 96;

type EditProfileScreenProps = {
  onBack: () => void;
  /** Opens the screen to create an account, for a guest. */
  onCreateAccount: () => void;
};

/**
 * The user's profile: the name Benchbite greets them with and, for an account, the photo, username
 * and about text friends see (#973, ADR 0236). A guest changes the name alone.
 */
export function EditProfileScreen({ onBack, onCreateAccount }: EditProfileScreenProps) {
  const { t } = useTranslation();
  const isAccount = useIsAccount();
  const name = useDisplayName();
  const social = useSocialProfile();
  // A guest's social profile is never asked for, so only an account waits for it.
  const queries = isAccount ? [name, social] : [name];

  if (!allLoaded(queries)) {
    return (
      <Screen onBack={onBack} title={t('profile.edit.title')}>
        <LoadState queries={queries} />
      </Screen>
    );
  }
  return (
    <ProfileForm
      savedName={name.data ?? null}
      saved={social.data ?? { username: null, about: null, photoPath: null }}
      isAccount={isAccount}
      onBack={onBack}
      onCreateAccount={onCreateAccount}
    />
  );
}

type ProfileFormProps = EditProfileScreenProps & {
  savedName: string | null;
  saved: SocialProfile;
  isAccount: boolean;
};

function ProfileForm({ savedName, saved, isAccount, onBack, onCreateAccount }: ProfileFormProps) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const [nameText, setNameText] = useState(savedName ?? '');
  const [usernameText, setUsernameText] = useState(saved.username ?? '');
  const [aboutText, setAboutText] = useState(saved.about ?? '');
  const [photo, setPhoto] = useState<PhotoChange>({ kind: 'keep' });
  const [menuOpen, setMenuOpen] = useState(false);
  const save = useSaveProfile({ name: savedName, social: saved });

  const username = usernameOf(usernameText);
  const check = useUsernameCheck(username, saved.username);
  const savedPhotoUrl = useProfilePhotoUrl(saved.photoPath);
  const photoUri =
    photo.kind === 'new' ? photo.uri : photo.kind === 'remove' ? null : savedPhotoUrl;
  const hasPhoto = photo.kind === 'new' || (photo.kind === 'keep' && saved.photoPath !== null);
  // A username refused as it was saved stays refused only while it is the one typed.
  const taken =
    check === 'taken' ||
    (save.error instanceof UsernameTakenError && save.variables?.social?.username === username);
  const blocked = isAccount && (check === 'invalid' || check === 'checking' || taken);

  const submit = () => {
    if (save.isPending || blocked) {
      return;
    }
    save.mutate(
      {
        name: displayNameOf(nameText),
        social: isAccount ? { username, about: aboutOf(aboutText), photo } : undefined,
      },
      { onSuccess: onBack },
    );
  };

  return (
    <KeyboardAvoiding>
      <Screen
        onBack={onBack}
        title={t('profile.edit.title')}
        action={<TextLink label={t('profile.save')} onPress={submit} disabled={save.isPending} />}
      >
        <View style={{ gap: spacing.lg }}>
          {isAccount ? (
            <View style={styles.photo}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('profile.photo.change')}
                onPress={() => setMenuOpen(true)}
              >
                <ProfileAvatar uri={photoUri} name={nameText} size={PHOTO_SIZE} />
                <PhotoBadge />
              </Pressable>
            </View>
          ) : null}
          <NameField
            value={nameText}
            onChange={setNameText}
            onSubmit={submit}
            editable={!save.isPending}
          />
          {isAccount ? null : <Text color="textMuted">{t('profile.nameMessage')}</Text>}
          {isAccount ? (
            <>
              <UsernameField
                value={usernameText}
                onChange={setUsernameText}
                check={taken ? 'taken' : check}
                changed={username !== saved.username}
                editable={!save.isPending}
              />
              <AboutField value={aboutText} onChange={setAboutText} editable={!save.isPending} />
              <Note tone="info">{t('profile.edit.whoSees')}</Note>
            </>
          ) : (
            <GuestCard onCreateAccount={onCreateAccount} />
          )}
          {save.isError && !taken ? <Text color="danger">{t('profile.edit.notSaved')}</Text> : null}
        </View>
      </Screen>
      {menuOpen ? (
        <PhotoMenu
          canRemove={hasPhoto}
          onPick={(uri) => setPhoto({ kind: 'new', uri })}
          onRemove={() => setPhoto({ kind: 'remove' })}
          onClose={() => setMenuOpen(false)}
        />
      ) : null}
    </KeyboardAvoiding>
  );
}

/** The camera in a dark circle on the photo, which says it can be changed. */
function PhotoBadge() {
  const { colors } = useTheme();
  return (
    <View style={[styles.badge, { backgroundColor: colors.text, borderColor: colors.background }]}>
      <Icon name="camera" color="background" size={18} />
    </View>
  );
}

const HINTS: Record<
  UsernameCheck,
  {
    key: 'rules' | 'invalid' | 'checking' | 'available' | 'taken' | 'unchecked';
    color: keyof ColorTokens;
  }
> = {
  none: { key: 'rules', color: 'textMuted' },
  invalid: { key: 'invalid', color: 'danger' },
  checking: { key: 'checking', color: 'textMuted' },
  available: { key: 'available', color: 'success' },
  taken: { key: 'taken', color: 'danger' },
  unchecked: { key: 'unchecked', color: 'textMuted' },
};

type UsernameFieldProps = {
  value: string;
  onChange: (value: string) => void;
  check: UsernameCheck;
  /** False while the username is the one saved, which needs no word that it is free. */
  changed: boolean;
  editable: boolean;
};

/** The username, after a fixed "@", with whether it can be saved under it. */
function UsernameField({ value, onChange, check, changed, editable }: UsernameFieldProps) {
  const { t } = useTranslation();
  const { colors, radii, spacing } = useTheme();
  const hint = check === 'available' && !changed ? HINTS.none : HINTS[check];
  return (
    <View style={{ gap: spacing.sm }}>
      <FieldLabel text={t('profile.username.label')} />
      <View
        style={[
          styles.username,
          {
            borderRadius: radii.md,
            borderColor: colors.border,
            backgroundColor: colors.surface,
            paddingHorizontal: spacing.md,
          },
        ]}
      >
        <Text color="textMuted" style={[typography.body, styles.at]}>
          @
        </Text>
        <TextInput
          accessibilityLabel={t('profile.username.label')}
          accessibilityHint={t(`profile.username.${hint.key}`)}
          value={value}
          onChangeText={onChange}
          editable={editable}
          maxLength={MAX_USERNAME_LENGTH}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="username"
          textContentType="username"
          placeholder={t('profile.username.placeholder')}
          placeholderTextColor={colors.placeholder}
          style={[typography.body, styles.usernameInput, { color: colors.text }]}
        />
      </View>
      <Text variant="caption" color={hint.color} accessibilityLiveRegion="polite">
        {t(`profile.username.${hint.key}`)}
      </Text>
    </View>
  );
}

type AboutFieldProps = {
  value: string;
  onChange: (value: string) => void;
  editable: boolean;
};

/** A line or two about the user, with how much of the limit is used. */
function AboutField({ value, onChange, editable }: AboutFieldProps) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const field = useFieldStyle();
  return (
    <View style={{ gap: spacing.sm }}>
      <FieldLabel text={t('profile.about.label')} />
      <TextInput
        accessibilityLabel={t('profile.about.label')}
        value={value}
        onChangeText={onChange}
        editable={editable}
        multiline
        maxLength={MAX_ABOUT_LENGTH}
        placeholder={t('profile.about.placeholder')}
        placeholderTextColor={colors.placeholder}
        style={[field, styles.about, { paddingVertical: spacing.md }]}
      />
      <Text variant="caption" color="textMuted" style={styles.count}>
        {t('profile.about.count', { length: value.length, max: MAX_ABOUT_LENGTH })}
      </Text>
    </View>
  );
}

/** For a guest: what an account adds to the profile, and the way to make one. */
function GuestCard({ onCreateAccount }: { onCreateAccount: () => void }) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  return (
    <Card>
      <View style={{ gap: spacing.md }}>
        <View style={[styles.guestRow, { gap: spacing.md }]}>
          <IconTile name="account" color="text" background="track" />
          <View style={styles.guestText}>
            <Text variant="label">{t('profile.guest.title')}</Text>
            <Text color="textMuted">{t('profile.guest.message')}</Text>
          </View>
        </View>
        <Button label={t('profile.guest.create')} variant="secondary" onPress={onCreateAccount} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  photo: {
    alignItems: 'center',
  },
  badge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // As useFieldStyle draws a field, around the input and the "@" before it.
  username: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    borderWidth: 1.5,
  },
  at: {
    fontSize: 18,
  },
  usernameInput: {
    flex: 1,
    fontSize: 18,
    alignSelf: 'stretch',
  },
  about: {
    minHeight: 96,
    textAlignVertical: 'top',
  },
  count: {
    alignSelf: 'flex-end',
  },
  guestRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  guestText: {
    flex: 1,
  },
});

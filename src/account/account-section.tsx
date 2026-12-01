import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DashedButton } from '@/components/ui/dashed-button';
import { Note } from '@/components/ui/note';
import { Icon } from '@/components/ui/icon';
import { IconTile } from '@/components/ui/icon-tile';
import { LinkPrompt } from '@/components/ui/link-prompt';
import { SettingRow } from '@/components/ui/setting-row';
import { Text } from '@/components/ui/text';
import { useIsAccount, useSessionUser, useUserEmail } from '@/providers/session-provider';
import { useTheme } from '@/theme';

import { accountErrorMessage, useSignOut } from './account';
import { useHasPassword } from './add-password';

/** The settings' account section: a guest is offered an account, an account can log out. */
export function AccountSection() {
  return useIsAccount() ? <SignedIn /> : <Guest />;
}

/** The way to delete all that is the user's, guest or account, at the end of the settings. */
export function DeleteAccountButton() {
  const { t } = useTranslation();
  return (
    <DashedButton
      icon="trash"
      label={t(useIsAccount() ? 'account.delete.delete' : 'account.delete.deleteGuest')}
      tone="danger"
      onPress={() => router.push('/account/delete')}
    />
  );
}

function Guest() {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  return (
    <Card style={{ gap: spacing.lg }}>
      <View style={[styles.row, { gap: spacing.md }]}>
        <IconTile name="shield" size={48} />
        <View style={styles.flex}>
          <Text variant="label">{t('settings.guestTitle')}</Text>
          <Text variant="caption" color="textMuted">
            {t('settings.guestMessage')}
          </Text>
        </View>
      </View>
      <Button label={t('settings.createAccount')} onPress={() => router.push('/account/create')} />
      <LinkPrompt
        question={t('account.haveAccount')}
        action={t('account.logIn')}
        onPress={() => router.push('/account/login')}
      />
    </Card>
  );
}

/**
 * How the account was made, as far as the settings tell it: with Apple when it has an Apple identity
 * and no email one (ADR 0184). An email account that later signed in with Apple keeps its password.
 */
function useSignsInWithApple(): boolean {
  const providers = useProviders();
  return providers.includes('apple') && !providers.includes('email');
}

/** The ways the account signs in that Auth lists for it, such as email, apple and google. */
function useProviders(): string[] {
  return (useSessionUser()?.app_metadata.providers as string[] | undefined) ?? [];
}

function SignedIn() {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const email = useUserEmail();
  const withApple = useSignsInWithApple();
  const signOut = useSignOut();
  // An account made with Apple or Google has no password until it adds one (ADR 0186). Until that
  // is read, an account with an email identity is taken to have one.
  const hasPassword = useHasPassword();
  const hasEmail = useProviders().includes('email');
  // Says so once the password is added, as this stays open under the screen that adds it.
  const [seen, setSeen] = useState(hasPassword);
  const [added, setAdded] = useState(false);
  if (hasPassword !== seen) {
    setAdded(seen === false && hasPassword === true);
    setSeen(hasPassword);
  }

  const logOut = () =>
    Alert.alert(t('settings.logOutTitle'), t('settings.logOutMessage'), [
      { text: t('editor.cancel'), style: 'cancel' },
      {
        text: t('settings.logOut'),
        style: 'destructive',
        // On success the app starts over as a new guest.
        onPress: () =>
          signOut.mutate(undefined, {
            onError: (error) =>
              Alert.alert(t('settings.logOutFailed'), accountErrorMessage(t, error)),
          }),
      },
    ]);

  return (
    <>
      <Card style={[styles.row, { gap: spacing.md }]}>
        {withApple ? (
          <IconTile name="apple" color="text" background="track" />
        ) : (
          <IconTile name="account" />
        )}
        <View style={styles.flex}>
          <Text variant="caption" color="textMuted">
            {t(withApple ? 'settings.signedInWithApple' : 'settings.signedInAs')}
          </Text>
          <Text variant="label" numberOfLines={1}>
            {email}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('settings.logOut')}
          accessibilityState={{ disabled: signOut.isPending }}
          disabled={signOut.isPending}
          onPress={logOut}
          style={({ pressed }) => [
            styles.logOut,
            { opacity: signOut.isPending ? 0.4 : pressed ? 0.6 : 1 },
          ]}
        >
          <Icon name="logOut" size={22} color="danger" weight="bold" />
        </Pressable>
      </Card>
      {added ? <Note tone="success">{t('settings.passwordAdded')}</Note> : null}
      {(hasPassword ?? hasEmail) ? (
        <SettingRow
          label={t('account.changePassword')}
          hint={t('account.changePasswordHint')}
          onPress={() => router.push('/account/password')}
        />
      ) : hasPassword === false ? (
        <SettingRow
          label={t('settings.addPassword')}
          note={t('settings.addPasswordNote')}
          hint={t('settings.addPasswordHint')}
          onPress={() => router.push('/account/add-password')}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  // At the card's edge, in line with the arrows of the rows around it.
  logOut: {
    width: 44,
    height: 44,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  flex: {
    flex: 1,
  },
});

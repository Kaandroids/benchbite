import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, Share, StyleSheet, TextInput, View } from 'react-native';

import { LoadState } from '@/components/load-state';
import { Button } from '@/components/ui/button';
import { Caption } from '@/components/ui/caption';
import { Card } from '@/components/ui/card';
import { FieldLabel, useFieldStyle } from '@/components/ui/field';
import { FormError } from '@/components/ui/form-error';
import { KeyboardAvoiding } from '@/components/ui/keyboard-avoiding';
import { closeThen } from '@/components/ui/sheet';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextLink } from '@/components/ui/text-link';
import { Toast } from '@/components/ui/toast';
import { reportError } from '@/lib/reporting';
import { useIsAccount } from '@/providers/session-provider';
import { fonts, useTheme } from '@/theme';

import {
  friendLink,
  friendName,
  useFriendCode,
  UsernameNeededError,
  useRenewFriendCode,
  useSendFriendRequest,
  type FriendCard,
  type SendResult,
} from './friends';
import { AcceptedSheet } from './accepted-sheet';
import { Requests } from './requests';
import { GuestFriends } from './guest-friends';

type AddFriendScreenProps = {
  onBack: () => void;
  /** Opens Edit profile, to choose the username friends need first. */
  onOpenProfile: () => void;
  onCreateAccount: () => void;
  /** Opens the list of friends, where the requests sent are. */
  onOpenFriends: () => void;
  /** Opens what one friend sees, as after accepting their request. */
  onOpenSharing: (friendId: string) => void;
};

/**
 * Add friends (#821, screen 7): the user's code and link to share, a friend's code to enter, and
 * the requests to accept or decline.
 */
export function AddFriendScreen({
  onBack,
  onOpenProfile,
  onCreateAccount,
  onOpenFriends,
  onOpenSharing,
}: AddFriendScreenProps) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const isAccount = useIsAccount();
  const [toast, setToast] = useState<string | null>(null);
  const [accepted, setAccepted] = useState<FriendCard | null>(null);

  if (!isAccount) {
    return (
      <Screen onBack={onBack} title={t('friends.add.title')}>
        <GuestFriends onCreateAccount={onCreateAccount} />
      </Screen>
    );
  }
  return (
    <KeyboardAvoiding>
      <Screen onBack={onBack} title={t('friends.add.title')}>
        <View style={{ gap: spacing.lg }}>
          <CodeCard onOpenProfile={onOpenProfile} />
          <AddByCode onDone={setToast} />
          <Requests onDone={setToast} onAccepted={setAccepted} onOpenFriends={onOpenFriends} />
        </View>
      </Screen>
      {accepted ? (
        <AcceptedSheet
          name={friendName(accepted)}
          onChange={closeThen(
            () => setAccepted(null),
            () => onOpenSharing(accepted.userId),
          )}
          onClose={() => setAccepted(null)}
        />
      ) : null}
      {toast ? <Toast message={toast} onHide={() => setToast(null)} /> : null}
    </KeyboardAvoiding>
  );
}

/** The user's code, to share as a link or renew; first a username, if there is none. */
function CodeCard({ onOpenProfile }: { onOpenProfile: () => void }) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const code = useFriendCode();
  const renew = useRenewFriendCode();

  if (code.error instanceof UsernameNeededError) {
    return (
      <Card>
        <View style={{ gap: spacing.md }}>
          <Text variant="label">{t('friends.code.usernameTitle')}</Text>
          <Text color="textMuted">{t('friends.code.usernameMessage')}</Text>
          <Button label={t('friends.code.usernameAction')} onPress={onOpenProfile} />
        </View>
      </Card>
    );
  }
  if (code.data === undefined) {
    return <LoadState queries={[code]} />;
  }

  const share = () => {
    Share.share({ message: t('friends.code.shareMessage', { link: friendLink(code.data) }) }).catch(
      (error: unknown) => reportError('Could not share the friend link', error),
    );
  };
  const askRenew = () =>
    Alert.alert(t('friends.code.renewTitle'), t('friends.code.renewMessage'), [
      { text: t('friends.code.renewCancel'), style: 'cancel' },
      { text: t('friends.code.renew'), onPress: () => renew.mutate() },
    ]);

  return (
    <Card>
      <View style={[styles.center, { gap: spacing.md }]}>
        <Caption>{t('friends.code.title')}</Caption>
        {renew.isPending ? (
          <ActivityIndicator color={colors.primary} accessibilityLabel={t('common.loading')} />
        ) : (
          <Text selectable style={styles.code} accessibilityLabel={code.data.split('').join(' ')}>
            {code.data}
          </Text>
        )}
        <Text color="textMuted" style={styles.centerText}>
          {t('friends.code.message')}
        </Text>
        <View style={styles.full}>
          <Button label={t('friends.code.share')} onPress={share} />
        </View>
        <TextLink
          label={t('friends.code.renew')}
          tone="muted"
          onPress={askRenew}
          disabled={renew.isPending}
        />
        {renew.isError ? <FormError>{t('friends.code.renewFailed')}</FormError> : null}
      </View>
    </Card>
  );
}

const RESULT_TOASTS: Partial<Record<SendResult, 'friends.add.sent' | 'friends.add.nowFriends'>> = {
  sent: 'friends.add.sent',
  friends: 'friends.add.nowFriends',
};
const RESULT_ERRORS: Partial<
  Record<SendResult, 'friends.add.unknown' | 'friends.add.own' | 'friends.add.tooMany'>
> = {
  unknown: 'friends.add.unknown',
  own: 'friends.add.own',
  tooMany: 'friends.add.tooMany',
};

/** A friend's code, typed in, which sends them a request. */
function AddByCode({ onDone }: { onDone: (message: string) => void }) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const field = useFieldStyle();
  const [text, setText] = useState('');
  const send = useSendFriendRequest();
  // The same query as the code card's: once there is a code, the username is no longer missing.
  const code = useFriendCode();
  const result = send.data;
  const refused = result ? RESULT_ERRORS[result] : undefined;

  const submit = () => {
    if (send.isPending || text.trim() === '') {
      return;
    }
    send.mutate(text, {
      onSuccess: (sent) => {
        const toast = RESULT_TOASTS[sent];
        if (toast) {
          setText('');
          onDone(t(toast));
        }
      },
    });
  };

  return (
    <View style={{ gap: spacing.sm }}>
      <FieldLabel text={t('friends.add.codeLabel')} />
      <View style={[styles.row, { gap: spacing.sm }]}>
        <TextInput
          accessibilityLabel={t('friends.add.codeLabel')}
          value={text}
          onChangeText={(value) => {
            setText(value);
            send.reset();
          }}
          onSubmitEditing={submit}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={12}
          returnKeyType="send"
          placeholder={t('friends.add.codePlaceholder')}
          placeholderTextColor={colors.placeholder}
          style={[field, styles.input]}
        />
        <Button
          label={t('friends.add.send')}
          size="small"
          variant="secondary"
          loading={send.isPending}
          onPress={submit}
        />
      </View>
      {refused ? <FormError>{t(refused)}</FormError> : null}
      {send.error instanceof UsernameNeededError ? (
        code.data === undefined ? (
          <FormError>{t('friends.code.usernameTitle')}</FormError>
        ) : null
      ) : send.isError ? (
        <FormError>{t('friends.add.failed')}</FormError>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    alignItems: 'center',
  },
  centerText: {
    textAlign: 'center',
  },
  code: {
    fontFamily: fonts.black,
    fontSize: 32,
    lineHeight: 40,
    letterSpacing: 4,
  },
  full: {
    alignSelf: 'stretch',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  input: {
    flex: 1,
    fontSize: 18,
    letterSpacing: 2,
  },
});

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, View } from 'react-native';

import { allLoaded, LoadState } from '@/components/load-state';
import { Card } from '@/components/ui/card';
import { LinkRow } from '@/components/ui/link-row';
import { Screen } from '@/components/ui/screen';
import { Section } from '@/components/ui/section';
import { Sheet, SheetTitle } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { TextLink } from '@/components/ui/text-link';
import { Toast } from '@/components/ui/toast';
import { useDateFormat } from '@/i18n/dates';
import { useTheme } from '@/theme';

import { FriendRow } from './friend-row';
import { useFriendsOverview, type FriendCard } from './friends';
import { SCOPES, useMySharing, type FriendSharing, type ShareScope } from './sharing';
import { ScopeRow, useSharingChanger } from './sharing-controls';

type PrivacyScreenProps = {
  onBack: () => void;
  /** Opens what one friend sees. */
  onOpenFriend: (friendId: string) => void;
  /** Opens the list of friends, where the blocked users are. */
  onOpenBlocked: () => void;
};

/**
 * Privacy for friends (#966, screen 15): the default for all friends, the friends with exceptions,
 * and the consent to share health data, which can be withdrawn here (#975).
 */
export function PrivacyScreen({ onBack, onOpenFriend, onOpenBlocked }: PrivacyScreenProps) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const sharing = useMySharing();
  const overview = useFriendsOverview();
  const [toast, setToast] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const changer = useSharingChanger(() => setToast(t('common.saveFailed')));
  const formatDate = useDateFormat('medium');
  const title = t('friends.privacy.title');

  if (!allLoaded([sharing, overview]) || !sharing.data || !overview.data) {
    return (
      <Screen onBack={onBack} title={title}>
        <LoadState queries={[sharing, overview]} />
      </Screen>
    );
  }
  const { defaults, friends, consentGivenAt } = sharing.data;
  const cards = new Map(overview.data.friends.map((card) => [card.userId, card]));
  const withExceptions = friends.filter((friend) => Object.keys(friend.exceptions).length > 0);
  const withoutExceptions = overview.data.friends.filter(
    (card) => !withExceptions.some((friend) => friend.userId === card.userId),
  );

  const setDefault = (scope: ShareScope, shared: boolean) => {
    if (!shared || consentGivenAt === null) {
      changer.run({ kind: 'default', scope, shared });
      return;
    }
    // Turning a scope on for everyone, friends added later too, is asked first (screen 16).
    Alert.alert(
      t('friends.privacy.confirmAllTitle'),
      t('friends.privacy.confirmAllMessage', {
        scope: t(`friends.scopes.${scope}.title`),
        count: overview.data?.friends.length ?? 0,
      }),
      [
        { text: t('friends.privacy.confirmAllCancel'), style: 'cancel' },
        {
          text: t('friends.privacy.confirmAll'),
          onPress: () => changer.run({ kind: 'default', scope, shared }),
        },
      ],
    );
  };
  const askWithdraw = () =>
    Alert.alert(t('friends.privacy.withdrawTitle'), t('friends.privacy.withdrawMessage'), [
      { text: t('friends.privacy.withdrawCancel'), style: 'cancel' },
      {
        text: t('friends.privacy.withdrawConfirm'),
        style: 'destructive',
        onPress: () => changer.run({ kind: 'withdraw' }),
      },
    ]);

  return (
    <>
      <Screen onBack={onBack} title={title}>
        <View style={{ gap: spacing.lg }}>
          <Section title={t('friends.privacy.defaults')}>
            <Card list>
              <View style={{ paddingHorizontal: spacing.md }}>
                {SCOPES.map(({ scope, under }, index) => (
                  <ScopeRow
                    key={scope}
                    scope={scope}
                    first={index === 0}
                    value={defaults.includes(scope)}
                    disabled={under !== undefined && !defaults.includes(under)}
                    onChange={(shared) => setDefault(scope, shared)}
                  />
                ))}
              </View>
            </Card>
            <Text variant="caption" color="textMuted">
              {t('friends.privacy.history')}
            </Text>
          </Section>
          <Section title={t('friends.privacy.exceptions', { count: withExceptions.length })}>
            <Card list>
              <View style={{ paddingHorizontal: spacing.md }}>
                {withExceptions.map((friend) => {
                  const card = cards.get(friend.userId);
                  return (
                    <FriendRow
                      key={friend.userId}
                      name={card?.name ?? null}
                      username={card?.username}
                      photoPath={card?.photoPath}
                      detail={exceptionLine(
                        friend,
                        (scope) => t(`friends.scopes.${scope}.title`),
                        (scopes) => t('friends.privacy.alsoSees', { scopes }),
                        (scopes) => t('friends.privacy.notSees', { scopes }),
                      )}
                      hint={t('friends.privacy.openFriend')}
                      onPress={() => onOpenFriend(friend.userId)}
                    />
                  );
                })}
                <LinkRow
                  label={t('friends.privacy.addException')}
                  icon="forward"
                  first={withExceptions.length === 0}
                  onPress={() => setChoosing(true)}
                />
              </View>
            </Card>
          </Section>
          <Card list>
            <View
              style={{
                paddingHorizontal: spacing.md,
                paddingVertical: spacing.md,
                gap: spacing.xs,
              }}
            >
              <Text variant="label">{t('friends.privacy.consent')}</Text>
              {consentGivenAt ? (
                <>
                  <Text variant="caption" color="textMuted">
                    {t('friends.privacy.consentGiven', {
                      date: formatDate(new Date(consentGivenAt)),
                    })}
                  </Text>
                  <TextLink
                    label={t('friends.privacy.withdraw')}
                    tone="danger"
                    align="start"
                    onPress={askWithdraw}
                  />
                </>
              ) : (
                <Text variant="caption" color="textMuted">
                  {t('friends.privacy.consentNone')}
                </Text>
              )}
            </View>
          </Card>
          <Card list>
            <View style={{ paddingHorizontal: spacing.md }}>
              <LinkRow
                label={t('friends.privacy.blocked', { count: overview.data.blocked.length })}
                icon="forward"
                first
                onPress={onOpenBlocked}
              />
            </View>
          </Card>
          <Text variant="caption" color="textMuted">
            {t('friends.privacy.footer')}
          </Text>
        </View>
      </Screen>
      {choosing ? (
        <ChooseFriend
          friends={withoutExceptions}
          onChoose={(friendId) => {
            setChoosing(false);
            onOpenFriend(friendId);
          }}
          onClose={() => setChoosing(false)}
        />
      ) : null}
      {changer.sheet}
      {toast ? <Toast message={toast} onHide={() => setToast(null)} /> : null}
    </>
  );
}

/** What a friend sees beyond the default, and what not, as "Also sees …" and "Doesn't see …". */
function exceptionLine(
  friend: FriendSharing,
  scopeTitle: (scope: ShareScope) => string,
  alsoSees: (scopes: string) => string,
  notSees: (scopes: string) => string,
): string {
  const names = (shared: boolean) =>
    SCOPES.filter(({ scope }) => friend.exceptions[scope] === shared)
      .map(({ scope }) => scopeTitle(scope))
      .join(', ');
  const more = names(true);
  const less = names(false);
  return [more ? alsoSees(more) : null, less ? notSees(less) : null].filter(Boolean).join(' · ');
}

/** The friends without an exception, to choose one for a new exception. */
function ChooseFriend({
  friends,
  onChoose,
  onClose,
}: {
  friends: FriendCard[];
  onChoose: (friendId: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Sheet onClose={onClose}>
      <SheetTitle>{t('friends.privacy.chooseFriend')}</SheetTitle>
      {friends.length === 0 ? (
        <Text color="textMuted">{t('friends.privacy.noFriendsLeft')}</Text>
      ) : (
        friends.map((card) => (
          <FriendRow
            key={card.userId}
            name={card.name}
            username={card.username}
            photoPath={card.photoPath}
            hint={t('friends.privacy.openFriend')}
            onPress={() => onChoose(card.userId)}
          />
        ))
      )}
      <TextLink label={t('friends.menu.cancel')} tone="muted" onPress={onClose} />
    </Sheet>
  );
}

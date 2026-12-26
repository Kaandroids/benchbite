import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { allLoaded, LoadState } from '@/components/load-state';
import { Card } from '@/components/ui/card';
import { LinkRow } from '@/components/ui/link-row';
import { Screen } from '@/components/ui/screen';
import { Section } from '@/components/ui/section';
import { Text } from '@/components/ui/text';
import { TextLink } from '@/components/ui/text-link';
import { Toast } from '@/components/ui/toast';
import { TopBarButton } from '@/components/ui/top-bar-button';
import { useIsAccount } from '@/providers/session-provider';
import { useTheme } from '@/theme';

import { FriendRow } from './friend-row';
import { useFriendAction, useFriendsOverview, type FriendEnded } from './friends';
import { GuestFriends } from './guest-friends';

type FriendsListScreenProps = {
  onBack: () => void;
  onAdd: () => void;
  onCreateAccount: () => void;
  /** Opens Privacy for friends. */
  onOpenPrivacy: () => void;
  /** Opens a friend's profile. */
  onOpenProfile: (friendId: string) => void;
  /** What a friend's profile just did before it came back here, to say so. */
  done?: FriendEnded;
  /** Called once `done` was said, for it to be cleared and said again next time. */
  onDoneShown: () => void;
};

/** What the list says once the user ended a friendship from a profile. */
const DONE_MESSAGES = {
  removed: 'friends.list.removed',
  blocked: 'friends.list.blockedDone',
  reportedBlocked: 'friends.list.reportedBlocked',
} as const satisfies Record<FriendEnded, string>;

/** The user's friends, the requests they sent and the users they blocked (#821, screen 9). */
export function FriendsListScreen({
  onBack,
  onAdd,
  onCreateAccount,
  onOpenPrivacy,
  onOpenProfile,
  done,
  onDoneShown,
}: FriendsListScreenProps) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const isAccount = useIsAccount();
  const overview = useFriendsOverview();
  const cancel = useFriendAction('cancel');
  const unblock = useFriendAction('unblock');
  const [toast, setToast] = useState<string | null>(null);
  // The list stays open under a profile, which comes back here only with new params: each `done`
  // is said once, as it arrives, then cleared so that the same one can be said again.
  const [said, setSaid] = useState<FriendEnded | undefined>();
  if (done !== said) {
    setSaid(done);
    // A link can carry any text: only the known ones are said.
    if (done && Object.hasOwn(DONE_MESSAGES, done)) {
      setToast(t(DONE_MESSAGES[done]));
    }
  }
  useEffect(() => {
    if (done) onDoneShown();
  }, [done, onDoneShown]);
  const title = t('friends.list.title');
  const failed = () => setToast(t('common.saveFailed'));

  if (!isAccount) {
    return (
      <Screen onBack={onBack} title={title}>
        <GuestFriends onCreateAccount={onCreateAccount} />
      </Screen>
    );
  }
  const add = <TopBarButton icon="plus" label={t('friends.list.add')} onPress={onAdd} />;
  if (!allLoaded([overview])) {
    return (
      <Screen onBack={onBack} title={title} action={add}>
        <LoadState queries={[overview]} />
      </Screen>
    );
  }
  const { friends, sent, blocked } = overview.data ?? { friends: [], sent: [], blocked: [] };

  return (
    <>
      <Screen onBack={onBack} title={title} action={add}>
        <View style={{ gap: spacing.lg }}>
          <Card list>
            <View style={{ paddingHorizontal: spacing.md }}>
              <LinkRow
                label={t('friends.list.privacy')}
                icon="forward"
                first
                onPress={onOpenPrivacy}
              />
            </View>
          </Card>
          <Section title={t('friends.list.friends', { count: friends.length })}>
            {friends.length === 0 ? (
              <Text color="textMuted">{t('friends.list.none')}</Text>
            ) : (
              <Card list>
                <View style={{ paddingHorizontal: spacing.md }}>
                  {friends.map((card) => (
                    <FriendRow
                      key={card.userId}
                      name={card.name}
                      username={card.username}
                      photoPath={card.photoPath}
                      hint={t('friends.list.openProfile')}
                      onPress={() => onOpenProfile(card.userId)}
                    />
                  ))}
                </View>
              </Card>
            )}
          </Section>
          {sent.length > 0 ? (
            <Section title={t('friends.list.sent', { count: sent.length })}>
              <Card list>
                <View style={{ paddingHorizontal: spacing.md }}>
                  {sent.map((card) => (
                    <FriendRow
                      key={card.userId}
                      name={card.name}
                      username={card.username}
                      photoPath={card.photoPath}
                      end={
                        <TextLink
                          label={t('friends.list.cancel')}
                          tone="muted"
                          onPress={() => cancel.mutate(card.userId, { onError: failed })}
                        />
                      }
                    />
                  ))}
                </View>
              </Card>
            </Section>
          ) : null}
          {blocked.length > 0 ? (
            <Section title={t('friends.list.blocked', { count: blocked.length })}>
              <Card list>
                <View style={{ paddingHorizontal: spacing.md }}>
                  {blocked.map((card) => (
                    <FriendRow
                      key={card.userId}
                      name={card.name}
                      end={
                        <TextLink
                          label={t('friends.list.unblock')}
                          tone="muted"
                          onPress={() => unblock.mutate(card.userId, { onError: failed })}
                        />
                      }
                    />
                  ))}
                </View>
              </Card>
            </Section>
          ) : null}
        </View>
      </Screen>
      {toast ? <Toast message={toast} onHide={() => setToast(null)} /> : null}
    </>
  );
}

import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { allLoaded, LoadState } from '@/components/load-state';
import { Caption } from '@/components/ui/caption';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextLink } from '@/components/ui/text-link';
import { Toast } from '@/components/ui/toast';
import { TopBarButton } from '@/components/ui/top-bar-button';
import { useIsAccount } from '@/providers/session-provider';
import { useTheme } from '@/theme';

import { FriendMenu } from './friend-menu';
import { FriendRow } from './friend-row';
import { useFriendAction, useFriendsOverview, type FriendCard } from './friends';
import { GuestFriends } from './guest-friends';

type FriendsListScreenProps = {
  onBack: () => void;
  onAdd: () => void;
  onCreateAccount: () => void;
};

/** The user's friends, the requests they sent and the users they blocked (#821, screen 9). */
export function FriendsListScreen({ onBack, onAdd, onCreateAccount }: FriendsListScreenProps) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const isAccount = useIsAccount();
  const overview = useFriendsOverview();
  const cancel = useFriendAction('cancel');
  const remove = useFriendAction('remove');
  const block = useFriendAction('block');
  const unblock = useFriendAction('unblock');
  const [menu, setMenu] = useState<FriendCard | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const title = t('friends.list.title');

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
                      hint={t('friends.list.openMenu')}
                      onPress={() => setMenu(card)}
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
                          onPress={() => cancel.mutate(card.userId)}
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
                          onPress={() => unblock.mutate(card.userId)}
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
      {menu ? (
        <FriendMenu
          name={menu.name ?? (menu.username ? `@${menu.username}` : '')}
          onRemove={() =>
            remove.mutate(menu.userId, { onSuccess: () => setToast(t('friends.list.removed')) })
          }
          onBlock={() =>
            block.mutate(menu.userId, { onSuccess: () => setToast(t('friends.list.blockedDone')) })
          }
          onClose={() => setMenu(null)}
        />
      ) : null}
      {toast ? <Toast message={toast} onHide={() => setToast(null)} /> : null}
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.sm }}>
      <Caption accessibilityRole="header">{title}</Caption>
      {children}
    </View>
  );
}

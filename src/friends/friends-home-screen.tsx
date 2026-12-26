import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { allLoaded, LoadState } from '@/components/load-state';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { LinkRow } from '@/components/ui/link-row';
import { MessageView } from '@/components/ui/message-view';
import { Screen } from '@/components/ui/screen';
import { closeThen, Sheet, SheetTitle } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { Toast } from '@/components/ui/toast';
import { TopBarButton } from '@/components/ui/top-bar-button';
import { ProfileAvatar } from '@/profile/profile-avatar';
import { useProfilePhotoUrl } from '@/profile/social-profile';
import { useIsAccount } from '@/providers/session-provider';
import { useTheme } from '@/theme';

import { AcceptedSheet } from './accepted-sheet';
import { Requests } from './add-friend-screen';
import { FeedCard } from './feed-card';
import { useFeedSummary, useFriendsFeed, useMarkFeedSeen, useSetHighFive } from './feed';
import { friendName, type FriendCard } from './friends';
import { GuestFriends } from './guest-friends';

type FriendsHomeScreenProps = {
  onBack: () => void;
  onAdd: () => void;
  onOpenList: () => void;
  onOpenPrivacy: () => void;
  onOpenProfile: () => void;
  onOpenFriend: (friendId: string) => void;
  onOpenSharing: (friendId: string) => void;
  onOpenHighFives: () => void;
  onCreateAccount: () => void;
};

/**
 * Friends (#967, screen 2): the requests waiting, who trained today, the high fives received, and
 * the feed of what friends share, with the menu (2b) and the way to add a friend. Looking at it
 * clears what is new on Today.
 */
export function FriendsHomeScreen(props: FriendsHomeScreenProps) {
  const { onBack, onAdd, onCreateAccount } = props;
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const isAccount = useIsAccount();
  const summary = useFeedSummary();
  const feed = useFriendsFeed();
  const markSeen = useMarkFeedSeen();
  const highFive = useSetHighFive();
  const [menuOpen, setMenuOpen] = useState(false);
  const [accepted, setAccepted] = useState<FriendCard | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const { mutate: markFeedSeen } = markSeen;
  useFocusEffect(
    useCallback(() => {
      if (isAccount) markFeedSeen();
    }, [isAccount, markFeedSeen]),
  );
  const title = t('friends.list.title');

  if (!isAccount) {
    return (
      <Screen onBack={onBack} title={title}>
        <GuestFriends onCreateAccount={onCreateAccount} />
      </Screen>
    );
  }
  const actions = (
    <View style={styles.row}>
      <TopBarButton icon="more" label={t('friends.home.more')} onPress={() => setMenuOpen(true)} />
      <TopBarButton icon="plus" label={t('friends.list.add')} onPress={onAdd} />
    </View>
  );
  if (!allLoaded([summary, feed]) || !summary.data || !feed.data) {
    return (
      <Screen onBack={onBack} title={title} action={actions}>
        <LoadState queries={[summary, feed]} />
      </Screen>
    );
  }
  const entries = feed.data.pages.flat();

  return (
    <>
      <Screen onBack={onBack} title={title} action={actions}>
        <View style={{ gap: spacing.lg }}>
          <Requests onDone={setToast} onAccepted={setAccepted} onOpenFriends={props.onOpenList} />
          {summary.data.friends === 0 ? (
            <NoFriends onAdd={onAdd} />
          ) : (
            <>
              <Card list>
                <View style={{ paddingHorizontal: spacing.md }}>
                  {summary.data.trainedToday.length > 0 ? (
                    <TrainedToday friends={summary.data.trainedToday} onOpen={props.onOpenFriend} />
                  ) : null}
                  <LinkRow
                    label={t('friends.home.highFives')}
                    icon="forward"
                    first={summary.data.trainedToday.length === 0}
                    onPress={props.onOpenHighFives}
                  />
                </View>
              </Card>
              {entries.length === 0 ? (
                <Text color="textMuted">{t('friends.home.nothingShared')}</Text>
              ) : (
                entries.map((entry) => (
                  <FeedCard
                    key={`${entry.friend.userId}:${entry.key}`}
                    entry={entry}
                    onOpenFriend={() => props.onOpenFriend(entry.friend.userId)}
                    onHighFive={(given) =>
                      highFive.mutate(
                        { entry, given },
                        { onError: () => setToast(t('common.saveFailed')) },
                      )
                    }
                  />
                ))
              )}
              {feed.hasNextPage ? (
                <Button
                  label={t('friends.home.moreEntries')}
                  variant="secondary"
                  loading={feed.isFetchingNextPage}
                  onPress={() => void feed.fetchNextPage()}
                />
              ) : null}
            </>
          )}
        </View>
      </Screen>
      {menuOpen ? (
        <Sheet onClose={() => setMenuOpen(false)}>
          <SheetTitle>{title}</SheetTitle>
          <View style={{ gap: spacing.md }}>
            <Button
              label={t('friends.home.myFriends')}
              variant="secondary"
              onPress={closeThen(() => setMenuOpen(false), props.onOpenList)}
            />
            <Button
              label={t('friends.list.privacy')}
              variant="secondary"
              onPress={closeThen(() => setMenuOpen(false), props.onOpenPrivacy)}
            />
            <Button
              label={t('friends.home.myProfile')}
              variant="secondary"
              onPress={closeThen(() => setMenuOpen(false), props.onOpenProfile)}
            />
          </View>
        </Sheet>
      ) : null}
      {accepted ? (
        <AcceptedSheet
          name={friendName(accepted)}
          onChange={closeThen(
            () => setAccepted(null),
            () => props.onOpenSharing(accepted.userId),
          )}
          onClose={() => setAccepted(null)}
        />
      ) : null}
      {toast ? <Toast message={toast} onHide={() => setToast(null)} /> : null}
    </>
  );
}

/** The friends who trained today, each with a ring, as the strip at the top (screen 2). */
function TrainedToday({
  friends,
  onOpen,
}: {
  friends: FriendCard[];
  onOpen: (friendId: string) => void;
}) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  return (
    <View style={[styles.row, { gap: spacing.md, paddingVertical: spacing.md }]}>
      <View style={styles.flex}>
        <Text variant="label">{t('friends.home.trainedToday')}</Text>
        <Text variant="caption" color="textMuted">
          {t('friends.home.friendsCount', { count: friends.length })}
        </Text>
      </View>
      {friends.slice(0, 3).map((friend) => (
        <TrainedFriend key={friend.userId} friend={friend} onPress={() => onOpen(friend.userId)} />
      ))}
    </View>
  );
}

function TrainedFriend({ friend, onPress }: { friend: FriendCard; onPress: () => void }) {
  const { colors } = useTheme();
  const photoUrl = useProfilePhotoUrl(friend.photoPath);
  const name = friendName(friend);
  return (
    <View style={styles.trained}>
      <View style={[styles.ring, { borderColor: colors.success }]}>
        <ProfileAvatar uri={photoUrl} name={friend.name ?? friend.username} size={40} />
      </View>
      <Text variant="caption" numberOfLines={1} accessibilityRole="link" onPress={onPress}>
        {name}
      </Text>
    </View>
  );
}

/** Before the first friend (screen 3): what friends are for, and the way to add one. */
function NoFriends({ onAdd }: { onAdd: () => void }) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.xl }}>
      <MessageView
        icon="account"
        title={t('friends.guest.title')}
        message={t('friends.home.emptyMessage')}
      />
      <Button label={t('friends.home.invite')} onPress={onAdd} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  flex: {
    flex: 1,
  },
  trained: {
    width: 56,
    alignItems: 'center',
  },
  ring: {
    borderWidth: 2,
    borderRadius: 24,
    padding: 2,
  },
});

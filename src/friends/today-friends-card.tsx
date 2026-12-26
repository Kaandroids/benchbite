import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { IconTile } from '@/components/ui/icon-tile';
import { Text } from '@/components/ui/text';
import { useIsAccount } from '@/providers/session-provider';
import { useTheme } from '@/theme';

import { useEntryLabel } from './entry-label';
import { useFeedSummary, type FeedSummary } from './feed';
import { friendName } from './friends';

/**
 * The Friends card at the end of Today (#967, screens 1 and 1b): who trained today and the latest
 * entry, the requests waiting, or the way to the first friend; a count of what is new. Opens the
 * Friends screen. Today shows it only in development builds until Friends ships.
 */
export function TodayFriendsCard() {
  const isAccount = useIsAccount();
  const summary = useFeedSummary();
  if (!isAccount) {
    return <FriendsCard guest />;
  }
  if (!summary.data) {
    return null;
  }
  return <FriendsCard summary={summary.data} />;
}

function FriendsCard({ summary, guest = false }: { summary?: FeedSummary; guest?: boolean }) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const entryLabel = useEntryLabel();
  const count = (summary?.newEntries ?? 0) + (summary?.requests ?? 0);
  // The latest entry in a line, as "Selin · Meal: Lunch".
  const latestLine = (latest: NonNullable<FeedSummary['latest']>) =>
    `${friendName(latest.friend)} · ${entryLabel(
      latest.kind === 'workout' ? { kind: 'workout' } : { kind: 'meals', meal: latest.meal },
    )}`;
  let title: string;
  let detail: string;
  if (guest || !summary) {
    title = t('friends.today.guestTitle');
    detail = t('friends.today.guestDetail');
  } else if (summary.friends === 0 && summary.requests === 0) {
    title = t('friends.guest.title');
    detail = t('friends.today.noFriends');
  } else if (summary.requests > 0) {
    title = t('friends.today.requests', { count: summary.requests });
    detail = t('friends.today.openToAccept');
  } else if (summary.trainedToday.length > 0) {
    title = t('friends.today.trained', {
      names: summary.trainedToday.map((friend) => friendName(friend)).join(', '),
    });
    detail = summary.latest ? latestLine(summary.latest) : '';
  } else if (summary.newEntries > 0 && summary.latest) {
    title = t('friends.today.newEntries', { count: summary.newEntries });
    detail = latestLine(summary.latest);
  } else {
    title = t('friends.today.friends', { count: summary.friends });
    detail = t('friends.today.nothingNew');
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[t('friends.list.title'), title, detail].filter(Boolean).join(', ')}
      onPress={() => router.push('/friends')}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
    >
      <Card>
        <View style={{ gap: spacing.md }}>
          <View style={[styles.row, { gap: spacing.sm }]}>
            <Text variant="label" style={styles.flex}>
              {t('friends.list.title')}
            </Text>
            {count > 0 ? (
              <View style={[styles.count, { backgroundColor: colors.textMuted }]}>
                <Text variant="caption" style={{ color: colors.surface }}>
                  {count > 9 ? '9+' : count}
                </Text>
              </View>
            ) : null}
            <Icon name="forward" size={18} color="textMuted" />
          </View>
          <View style={[styles.row, { gap: spacing.md }]}>
            <IconTile name="account" size={40} color="text" background="track" />
            <View style={styles.flex}>
              <Text variant="bodyStrong">{title}</Text>
              {detail ? (
                <Text variant="caption" color="textMuted" numberOfLines={1}>
                  {detail}
                </Text>
              ) : null}
            </View>
          </View>
        </View>
      </Card>
    </Pressable>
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
  count: {
    minWidth: 22,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

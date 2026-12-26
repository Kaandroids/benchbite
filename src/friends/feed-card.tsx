import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { PillButton } from '@/components/ui/pill-button';
import { Text } from '@/components/ui/text';
import { sameDay, useClockFormat, useDurationFormat, useShortDateFormat } from '@/i18n/dates';
import { useNumberFormat } from '@/i18n/units';
import { ProfileAvatar } from '@/profile/profile-avatar';
import { useProfilePhotoUrl } from '@/profile/social-profile';
import { useTheme } from '@/theme';

import type { FeedEntry } from './feed';
import { friendName } from './friends';

type FeedCardProps = {
  entry: FeedEntry;
  onHighFive: (given: boolean) => void;
  /** Opens the friend's profile. */
  onOpenFriend: () => void;
};

/**
 * An entry of the feed (screen 2): the friend as its heading, what they did and when, what it
 * held, and a high five.
 */
export function FeedCard({ entry, onHighFive, onOpenFriend }: FeedCardProps) {
  const { t } = useTranslation();
  const { colors, radii, spacing } = useTheme();
  const photoUrl = useProfilePhotoUrl(entry.friend.photoPath);
  const when = useWhen();
  const { format } = useNumberFormat();
  const duration = useDurationFormat();
  const name = friendName(entry.friend);
  const what =
    entry.kind === 'workout'
      ? entry.name
        ? t('friends.feed.workoutNamed', { name: entry.name })
        : t('friends.feed.workout')
      : t('friends.feed.meal', { meal: t(`nutrition.meals.${entry.meal}`) });

  return (
    <Card>
      <View style={{ gap: spacing.md }}>
        <View style={[styles.row, { gap: spacing.md }]}>
          <ProfileAvatar
            uri={photoUrl}
            name={entry.friend.name ?? entry.friend.username}
            size={40}
          />
          <View style={styles.flex}>
            <Text
              variant="label"
              accessibilityRole="link"
              onPress={onOpenFriend}
              accessibilityHint={t('friends.list.openProfile')}
            >
              {name}
            </Text>
            <Text variant="caption" color="textMuted">
              {what} · {when(entry.at)}
            </Text>
          </View>
        </View>
        {entry.kind === 'workout' ? (
          <View style={[styles.row, { gap: spacing.sm }]}>
            {[
              { value: duration(entry.minutes), label: t('friends.feed.time') },
              { value: `${format(entry.liftedKg)} kg`, label: t('friends.feed.lifted') },
              { value: format(entry.sets), label: t('friends.feed.sets') },
            ].map((stat) => (
              <View
                key={stat.label}
                style={[
                  styles.stat,
                  {
                    backgroundColor: colors.background,
                    borderRadius: radii.md,
                    padding: spacing.sm,
                  },
                ]}
              >
                <Text variant="label">{stat.value}</Text>
                <Text variant="caption" color="textMuted">
                  {stat.label}
                </Text>
              </View>
            ))}
          </View>
        ) : (
          <View style={{ gap: spacing.sm }}>
            <Text>
              {entry.kcal === null
                ? t('friends.profile.entries', { count: entry.entries })
                : t('friends.feed.foodsKcal', { count: entry.entries, kcal: format(entry.kcal) })}
            </Text>
            {entry.waterMl > 0 ? (
              <View
                style={[
                  styles.row,
                  {
                    gap: spacing.sm,
                    backgroundColor: colors.waterBackground,
                    borderRadius: radii.md,
                    padding: spacing.sm,
                  },
                ]}
              >
                <Icon name="water" size={16} color="water" />
                <Text variant="caption">
                  {t('friends.profile.water', { ml: format(entry.waterMl) })}
                </Text>
              </View>
            ) : null}
          </View>
        )}
        <View style={styles.start}>
          <PillButton
            icon="hand"
            variant={entry.myHighFive ? 'soft' : 'neutral'}
            label={
              entry.highFives > 0
                ? t('friends.feed.highFiveCount', { count: entry.highFives })
                : t('friends.feed.highFive')
            }
            accessibilityLabel={
              entry.myHighFive ? t('friends.feed.takeBack') : t('friends.feed.give')
            }
            onPress={() => onHighFive(!entry.myHighFive)}
          />
        </View>
      </View>
    </Card>
  );
}

/** When an entry was, as a time today or a day and time before. */
function useWhen() {
  const today = new Date();
  const clock = useClockFormat();
  const day = useShortDateFormat(today);
  return (at: string) => {
    const moment = new Date(at);
    return sameDay(moment, today) ? clock(moment) : `${day(moment)} ${clock(moment)}`;
  };
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  flex: {
    flex: 1,
  },
  stat: {
    flex: 1,
    alignItems: 'center',
  },
  start: {
    alignSelf: 'flex-start',
  },
});

import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { allLoaded, LoadState } from '@/components/load-state';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { sameDay, useClockFormat, useShortDateFormat } from '@/i18n/dates';
import { useTheme } from '@/theme';

import { useMyHighFives, type HighFive } from './feed';
import { FriendRow } from './friend-row';

/** The high fives the user got from friends, the newest first (screen 5). */
export function HighFivesScreen({
  onBack,
  onOpenFriend,
}: {
  onBack: () => void;
  onOpenFriend: (friendId: string) => void;
}) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const query = useMyHighFives();
  const today = new Date();
  const clock = useClockFormat();
  const day = useShortDateFormat(today);
  const title = t('friends.highFives.title');

  if (!allLoaded([query]) || !query.data) {
    return (
      <Screen onBack={onBack} title={title}>
        <LoadState queries={[query]} />
      </Screen>
    );
  }
  const when = (at: string) => {
    const moment = new Date(at);
    return sameDay(moment, today) ? clock(moment) : day(moment);
  };
  const what = (highFive: HighFive) => {
    if (highFive.key.startsWith('workout:')) {
      return highFive.workoutName
        ? t('friends.highFives.forWorkoutNamed', { name: highFive.workoutName })
        : t('friends.highFives.forWorkout');
    }
    const meal = highFive.key.split(':')[2];
    return t('friends.highFives.forMeal', {
      meal: t(`nutrition.meals.${(meal ?? 'snack') as 'breakfast' | 'lunch' | 'dinner' | 'snack'}`),
    });
  };

  return (
    <Screen onBack={onBack} title={title}>
      {query.data.length === 0 ? (
        <Text color="textMuted">{t('friends.highFives.none')}</Text>
      ) : (
        <Card list>
          <View style={{ paddingHorizontal: spacing.md }}>
            {query.data.map((highFive) => (
              <FriendRow
                key={`${highFive.friend.userId}:${highFive.key}`}
                name={highFive.friend.name}
                username={highFive.friend.username}
                photoPath={highFive.friend.photoPath}
                detail={`${what(highFive)} · ${when(highFive.at)}`}
                hint={t('friends.list.openProfile')}
                onPress={() => onOpenFriend(highFive.friend.userId)}
              />
            ))}
          </View>
        </Card>
      )}
    </Screen>
  );
}

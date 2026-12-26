import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { allLoaded, LoadState } from '@/components/load-state';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { useMomentFormat } from '@/i18n/dates';
import { useTheme } from '@/theme';

import { entryOfKey, useMyHighFives, type HighFive } from './feed';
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
  const when = useMomentFormat({ withTime: false });
  const title = t('friends.highFives.title');

  if (!allLoaded([query]) || !query.data) {
    return (
      <Screen onBack={onBack} title={title}>
        <LoadState queries={[query]} />
      </Screen>
    );
  }
  const what = (highFive: HighFive) => {
    const entry = entryOfKey(highFive.key);
    if (entry.kind === 'meals') {
      return t('friends.highFives.forMeal', { meal: t(`nutrition.meals.${entry.meal}`) });
    }
    return highFive.workoutName
      ? t('friends.highFives.forWorkoutNamed', { name: highFive.workoutName })
      : t('friends.highFives.forWorkout');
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
                detail={`${what(highFive)} · ${when(new Date(highFive.at))}`}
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

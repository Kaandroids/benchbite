import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { allLoaded, LoadState } from '@/components/load-state';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { LinkRow } from '@/components/ui/link-row';
import { Screen } from '@/components/ui/screen';
import { Section } from '@/components/ui/section';
import { Tag } from '@/components/ui/tag';
import { Text } from '@/components/ui/text';
import { Toast } from '@/components/ui/toast';
import { TopBarButton } from '@/components/ui/top-bar-button';
import {
  addDays,
  fromIsoDate,
  toIsoDate,
  useDateFormat,
  useWeekdayFormat,
  weekStart,
} from '@/i18n/dates';
import { useWeightLabel } from '@/i18n/units';
import { ProfileAvatar } from '@/profile/profile-avatar';
import { useProfilePhotoUrl } from '@/profile/social-profile';
import { useWeightUnit } from '@/profile/units';
import { useTheme } from '@/theme';

import { FriendMenu } from './friend-menu';
import { useFriendProfile, type FriendProfile } from './friend-profile';
import { friendName, useFriendAction, type FriendEnded } from './friends';
import { ReportProfileSheet } from './report-profile-sheet';
import { SCOPES } from './sharing';

type FriendProfileScreenProps = {
  friendId: string;
  onBack: () => void;
  /** Opens what the user shares with this friend. */
  onOpenSharing: () => void;
  /** Leaves the profile once the friend is removed or blocked, for the list to say so. */
  onEnded: (done: FriendEnded) => void;
};

/**
 * A friend's profile (#966, screen 11): who they are, what they share with the user, and each part
 * they share, with the menu to remove or block them and the way to what they see.
 */
export function FriendProfileScreen({
  friendId,
  onBack,
  onOpenSharing,
  onEnded,
}: FriendProfileScreenProps) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  const query = useFriendProfile(friendId);
  const remove = useFriendAction('remove');
  const block = useFriendAction('block');
  const [menuOpen, setMenuOpen] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const photoUrl = useProfilePhotoUrl(query.data?.profile.photoPath ?? null);

  if (!allLoaded([query]) || query.data === undefined) {
    return (
      <Screen onBack={onBack} title={t('friends.list.title')}>
        <LoadState queries={[query]} />
      </Screen>
    );
  }
  const data = query.data;
  if (data === null) {
    return (
      <Screen onBack={onBack} title={t('friends.list.title')}>
        <Text color="textMuted">{t('friends.sharing.gone')}</Text>
      </Screen>
    );
  }
  const name = friendName(data.profile);
  const failed = () => setToast(t('common.saveFailed'));

  return (
    <>
      <Screen
        onBack={onBack}
        title={name}
        action={
          <TopBarButton
            icon="more"
            label={t('friends.profile.more')}
            onPress={() => setMenuOpen(true)}
          />
        }
      >
        <View style={{ gap: spacing.lg }}>
          <View style={[styles.row, { gap: spacing.md }]}>
            <ProfileAvatar
              uri={photoUrl}
              name={data.profile.name ?? data.profile.username}
              size={72}
            />
            <View style={[styles.flex, { gap: spacing.xs }]}>
              {data.profile.username ? (
                <Text color="textMuted">@{data.profile.username}</Text>
              ) : null}
              {data.streak ? (
                <View style={styles.start}>
                  <Tag icon="flame" label={t('friends.profile.streak', { count: data.streak })} />
                </View>
              ) : null}
            </View>
          </View>
          {data.profile.about ? <Text>{data.profile.about}</Text> : null}
          <Section title={t('friends.profile.sharesWithYou')}>
            {data.sharesWithMe.length === 0 ? (
              <Text color="textMuted">{t('friends.profile.sharesNothing')}</Text>
            ) : (
              <View style={[styles.wrap, { gap: spacing.sm }]}>
                {SCOPES.filter(({ scope }) => data.sharesWithMe.includes(scope)).map(
                  ({ scope, icon }) => (
                    <Tag key={scope} icon={icon} label={t(`friends.scopes.${scope}.title`)} />
                  ),
                )}
              </View>
            )}
          </Section>
          {data.week ? <Week week={data.week} /> : null}
          {data.today ? <Today today={data.today} /> : null}
          {data.weight ? <Weight weight={data.weight} /> : null}
          {data.targets ? <Targets targets={data.targets} /> : null}
          <Card list>
            <View style={{ paddingHorizontal: spacing.md }}>
              <LinkRow
                label={t('friends.menu.sharing')}
                icon="forward"
                first
                onPress={onOpenSharing}
              />
            </View>
          </Card>
        </View>
      </Screen>
      {menuOpen ? (
        <FriendMenu
          name={name}
          onSharing={onOpenSharing}
          onRemove={() =>
            remove.mutate(friendId, {
              onSuccess: () => onEnded('removed'),
              onError: failed,
            })
          }
          onBlock={() =>
            block.mutate(friendId, {
              onSuccess: () => onEnded('blocked'),
              onError: failed,
            })
          }
          onReport={() => setReporting(true)}
          onClose={() => setMenuOpen(false)}
        />
      ) : null}
      {reporting ? (
        <ReportProfileSheet
          userId={friendId}
          onSent={(blocked) => {
            setReporting(false);
            if (blocked) {
              onEnded('reportedBlocked');
            } else {
              setToast(t('friends.report.sent'));
            }
          }}
          onClose={() => setReporting(false)}
        />
      ) : null}
      {toast ? <Toast message={toast} onHide={() => setToast(null)} /> : null}
    </>
  );
}

/** This week, Monday to Sunday: a dot for each day, filled when the friend trained. */
function Week({ week }: { week: NonNullable<FriendProfile['week']> }) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const weekday = useWeekdayFormat('narrow');
  const monday = weekStart(new Date());
  const days = Array.from({ length: 7 }, (_, index) => {
    const iso = toIsoDate(addDays(monday, index));
    return { iso, label: weekday(index + 1), trained: week.some((log) => log.day === iso) };
  });
  const minutes = week.reduce((sum, log) => sum + log.minutes, 0);
  return (
    <Section title={t('friends.profile.thisWeek')}>
      <Card>
        <View style={{ gap: spacing.md }}>
          <View style={styles.days}>
            {days.map((day) => (
              <View key={day.iso} style={[styles.day, { gap: spacing.xs }]}>
                <View
                  style={[
                    styles.dot,
                    { backgroundColor: day.trained ? colors.primaryButton : colors.track },
                  ]}
                />
                <Text variant="caption" color="textMuted">
                  {day.label}
                </Text>
              </View>
            ))}
          </View>
          <Text color="textMuted">
            {t('friends.profile.workouts', { count: week.length, minutes })}
          </Text>
        </View>
      </Card>
    </Section>
  );
}

/** Today's meals, by meal, and the water, with calories only when they are shared. */
function Today({ today }: { today: NonNullable<FriendProfile['today']> }) {
  const { t } = useTranslation();
  const { spacing } = useTheme();
  return (
    <Section title={t('friends.profile.today')}>
      <Card>
        <View style={{ gap: spacing.sm }}>
          {today.meals.length === 0 ? (
            <Text color="textMuted">{t('friends.profile.noMeals')}</Text>
          ) : (
            today.meals.map((meal) => (
              <View key={meal.meal} style={styles.row}>
                <Text variant="label" style={styles.flex}>
                  {t(`nutrition.meals.${meal.meal}`)}
                </Text>
                <Text color="textMuted">
                  {meal.kcal === null
                    ? t('friends.profile.entries', { count: meal.entries })
                    : t('friends.profile.kcal', { kcal: meal.kcal })}
                </Text>
              </View>
            ))
          )}
          <View style={[styles.row, { gap: spacing.sm }]}>
            <Icon name="water" size={16} color="water" />
            <Text color="textMuted">{t('friends.profile.water', { ml: today.waterMl })}</Text>
          </View>
        </View>
      </Card>
    </Section>
  );
}

/** The latest weight, in the user's unit. */
function Weight({ weight }: { weight: NonNullable<FriendProfile['weight']> }) {
  const { t } = useTranslation();
  const unit = useWeightUnit().data ?? 'kg';
  const label = useWeightLabel();
  const formatDate = useDateFormat('medium');
  return (
    <Section title={t('friends.scopes.body.title')}>
      <Card>
        <View style={styles.row}>
          <Text variant="label" style={styles.flex}>
            {label(weight.kg, unit)}
          </Text>
          <Text color="textMuted">{formatDate(fromIsoDate(weight.on))}</Text>
        </View>
      </Card>
    </Section>
  );
}

/** Today's targets for calories and macros. */
function Targets({ targets }: { targets: NonNullable<FriendProfile['targets']> }) {
  const { t } = useTranslation();
  return (
    <Section title={t('friends.scopes.targets.title')}>
      <Card>
        <Text>
          {t('friends.profile.targets', {
            kcal: targets.calories,
            protein: targets.proteinG,
            carbs: targets.carbsG,
            fat: targets.fatG,
          })}
        </Text>
      </Card>
    </Section>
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
  start: {
    alignSelf: 'flex-start',
  },
  wrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  days: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  day: {
    alignItems: 'center',
  },
  dot: {
    width: 28,
    height: 28,
    borderRadius: 14,
  },
});
